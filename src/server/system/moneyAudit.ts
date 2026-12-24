import { id, audit, need, type DB, type User } from "./db";
import { freeze, lockWallet } from "./moneyLedger";

// Credit movements are authoritative. The counters on each source are a cached projection.
// A discrepancy must not allow editing a movement or specifying a desired wallet balance.
const buckets = ["available", "reserved", "frozen", "spent", "withdrawn"] as const;
const rollup = `select b.id,b.user_id,b.source,b.issued,b.available,b.reserved,b.frozen,b.spent,b.withdrawn,
 m.*,h.active_holds from money_batches b cross join lateral (
  select count(*) filter(where from_bucket='issued')::int as grants,
  coalesce(sum(points) filter(where from_bucket='issued'),0)::int as orig,
  count(*) filter(where user_id<>b.user_id or not (
    (from_bucket='issued' and to_bucket='available') or
    (from_bucket='available' and to_bucket in ('reserved','withdrawn','frozen')) or
    (from_bucket='reserved' and to_bucket in ('available','frozen','spent')) or
    (from_bucket='spent' and to_bucket='available') or
    (from_bucket='frozen' and to_bucket in ('available','withdrawn'))
  ))::int as malformed,
  ${buckets.map((k) => "coalesce(sum(case when from_bucket='" + k + "' then -points when to_bucket='" + k + "' then points else 0 end),0)::int as log_" + k).join(", ")}
  from money_moves where batch_id=b.id
 ) m cross join lateral (
  select coalesce(sum(part.points),0)::int as active_holds from money_holds part
  join money_jobs job using(user_id,task_id) where part.batch_id=b.id and job.state='reserved'
 ) h`;
type Rollup = Record<string, any>;
function validLog(r: Rollup) {
  return (
    r.grants === 1 &&
    r.orig === r.issued &&
    r.malformed === 0 &&
    r.active_holds === r.log_reserved &&
    buckets.every((k) => Number.isSafeInteger(r["log_" + k]) && r["log_" + k] >= 0) &&
    buckets.reduce((n, k) => n + r["log_" + k], 0) === r.issued
  );
}
const matches = (r: Rollup) => validLog(r) && buckets.every((k) => r[k] === r["log_" + k]);
const fetchBatch = async (db: DB, id: string) => (await db.query(rollup + " where b.id=$1", [id])).rows[0];

export async function auditBalances(db: DB) {
  const snapshot = (await db.query(rollup + " order by b.user_id,b.id")).rows;
  let mismatches = 0;
  const totals: Record<string, Record<string, number>> = {};
  for (const candidate of snapshot) {
    const group = (totals[candidate.source] ??= {
      issued: 0,
      available: 0,
      reserved: 0,
      frozen: 0,
      spent: 0,
      withdrawn: 0,
    });
    group.issued += candidate.orig;
    for (const k of buckets) group[k] += candidate["log_" + k];
    if (matches(candidate)) continue;
    // Confirm a mismatch under the same lock used by creation and refund processing.
    await lockWallet(db, candidate.user_id);
    await db.query("select id from money_batches where id=$1 for update", [candidate.id]);
    const current = await fetchBatch(db, candidate.id);
    if (!current || matches(current)) continue;
    await db.query("update money_batches set blocked=true where id=$1", [candidate.id]);
    await db.query(
      `insert into money_exceptions(id,payment_id,summary) values($1,$2,$3)
      on conflict(id) do update set closed_at=null,resolution=null,actor=null,summary=excluded.summary,created_at=now()
      where money_exceptions.closed_at is not null`,
      [
        "ledger-" + candidate.id,
        candidate.id,
        "Credit ledger mismatch. Spending paused. Close with evidence to rebuild verified counters from the journal.",
      ],
    );
    mismatches++;
  }
  return { mismatches, checked: snapshot.length, totals };
}

// Claim + check + record are committed together. The next worker repeats a failed day.
export async function dailyBalanceCheck(db: DB) {
  const {
    rows: [claim],
  } = await db.query(`with tick as (select to_char(now() at time zone 'UTC','YYYY-MM-DD') as day)
    insert into money_actions(id,actor,action,object_id)
      select 'ledger-day-'||day,'money-worker','money.daily',day from tick
      on conflict do nothing returning id`);
  if (!claim) return;
  const report = await auditBalances(db);
  await db.query("update money_actions set reason=$2 where id=$1", [claim.id, JSON.stringify(report)]);
  return report;
}

export async function resolveLedger(db: DB, user: User, issue: string, memo: string) {
  const batch = issue.slice("ledger-".length);
  const {
    rows: [source],
  } = await db.query("select user_id from money_batches where id=$1", [batch]);
  need(source, "Missing credit source.", 404);
  // A refund or gateway dispute takes precedence over a successful audit.
  await db.query("select id from money_payments where id=$1 for update", [batch]);
  await lockWallet(db, source.user_id);
  await db.query("select id from money_batches where id=$1 for update", [batch]);
  const {
    rows: [record],
  } = await db.query("select closed_at from money_exceptions where id=$1 and payment_id=$2 for update", [
    issue,
    batch,
  ]);
  need(record, "Ledger case not found.", 404);
  if (record.closed_at) return;
  const r = await fetchBatch(db, batch);
  need(validLog(r), "Source or reservation evidence conflicts. The batch remains blocked.", 409);
  if (!matches(r)) {
    await db.query(
      `update money_batches set available=$2,reserved=$3,frozen=$4,spent=$5,withdrawn=$6 where id=$1`,
      [batch, ...buckets.map((k) => r["log_" + k])],
    );
  }
  const {
    rows: [pending],
  } = await db.query(
    `select p.id from money_payments p join money_receipts c on c.id=p.accepted
    where p.id=$1 and (c.dispute='open' or exists(select 1 from money_refunds f where f.receipt_id=c.id and f.state in ('requested','pending')
      and (p.kind='credits' or p.amount=(select sum(amount) from money_refunds where receipt_id=c.id and state in ('requested','pending','succeeded')))))`,
    [batch],
  );
  await db.query("update money_exceptions set closed_at=now(),actor=$2,resolution=$3 where id=$1", [
    issue,
    user.id,
    memo,
  ]);
  // A hold released during quarantine may have returned to frozen. Unfreeze it in a
  // new movement only after confirming that no independent source hold remains.
  if (!pending) await freeze(db, batch, "reconcile-" + id(), source.user_id, false);
  const checked = await fetchBatch(db, batch);
  need(matches(checked), "Reconciliation failed. The batch remains blocked.", 409);
  await audit(db, user.id, "money.rebuild", batch, {
    before: Object.fromEntries(buckets.map((k) => [k, r[k]])),
    after: Object.fromEntries(buckets.map((k) => [k, checked[k]])),
    blocked: !!pending,
    memo,
  });
}
