import { need, type DB } from "./db";
type Bucket = "issued" | "available" | "reserved" | "spent" | "frozen" | "withdrawn";

export async function wallet(db: DB, user: string) {
  const {
    rows: [w],
  } = await db.query(
    `select coalesce(sum(available) filter(where not blocked),0)::int as available,
    coalesce(sum(reserved),0)::int as reserved,coalesce(sum(frozen+case when blocked then available else 0 end),0)::int as frozen,
    coalesce(sum(available) filter(where not blocked and source='box'),0)::int as gift,
    coalesce(sum(available) filter(where not blocked and source<>'box'),0)::int as purchased
    from money_batches where user_id=$1`,
    [user],
  );
  return w as { available: number; reserved: number; frozen: number; gift: number; purchased: number };
}

export async function issue(db: DB, ref: string, summary: string, payment?: string) {
  await db.query(
    "insert into money_exceptions(id,payment_id,summary) values ($1,$2,$3) on conflict do nothing",
    [ref, payment, summary],
  );
}

// One transaction per customer wallet. Never call from outside a transaction.
export async function lockWallet(db: DB, user: string) {
  await db.query("select pg_advisory_xact_lock(hashtext('money'),hashtext($1))", [user]);
}
export async function move(
  db: DB,
  user: string,
  batch: string,
  reference: string,
  action: string,
  from: Bucket,
  to: Bucket,
  n: number,
) {
  need(Number.isSafeInteger(n) && n > 0 && from !== to && to !== "issued", "Invalid credit movement.");
  if (from !== "issued") {
    const change = await db.query(
      `update money_batches set ${from}=${from}-$1,${to}=${to}+$1 where user_id=$2 and id=$3 and ${from}>=$1`,
      [n, user, batch],
    );
    need(change.rowCount, "Credit source no longer available.", 409);
  }
  const balance = await wallet(db, user);
  await db.query(
    `insert into money_moves(batch_id,user_id,reference,action,from_bucket,to_bucket,points,balance_after) 
       values($1,$2,$3,$4,$5,$6,$7,$8)`,
    [batch, user, reference, action, from, to, n, balance.available],
  );
}
export async function grant(db: DB, user: string, batch: string, source: string, points: number) {
  if (points === 0) return;
  await lockWallet(db, user);
  const change = await db.query(
    "insert into money_batches(id,user_id,source,issued,available) values($1,$2,$3,$4,$4) on conflict do nothing",
    [batch, user, source, points],
  );
  if (change.rowCount)
    await move(
      db,
      user,
      batch,
      batch,
      source === "box" ? "gift" : source === "manual" ? "adjustment" : "top-up",
      "issued",
      "available",
      points,
    );
}
export async function reserve(db: DB, user: string, task: string, points: number) {
  if (!points) return;
  need(Number.isSafeInteger(points) && points > 0, "Invalid credit price.");
  await lockWallet(db, user);
  const previous = (await db.query("select * from money_jobs where user_id=$1 and task_id=$2", [user, task]))
    .rows[0];
  if (previous) {
    need(
      previous.points === points && previous.state === "reserved",
      "This task was already processed.",
      409,
    );
    return;
  }
  const sources = (
    await db.query(
      `select * from money_batches where user_id=$1 and available>0 and not blocked
    order by (source='box') desc,created_at,id for update`,
      [user],
    )
  ).rows;
  need(sources.reduce((a, b) => a + b.available, 0) >= points, "Not enough available credits.", 409);
  await db.query("insert into money_jobs(user_id,task_id,points) values($1,$2,$3)", [user, task, points]);
  let remaining = points;
  for (const row of sources) {
    const n = Math.min(remaining, row.available);
    await db.query("insert into money_holds(user_id,task_id,batch_id,points) values($1,$2,$3,$4)", [
      user,
      task,
      row.id,
      n,
    ]);
    await move(db, user, row.id, task, "hold", "available", "reserved", n);
    remaining -= n;
    if (!remaining) break;
  }
}

async function finish(db: DB, user: string, task: string, next: "released" | "spent" | "reversed") {
  await lockWallet(db, user);
  const state = (
    await db.query("select state from money_jobs where user_id=$1 and task_id=$2 for update", [user, task])
  ).rows[0]?.state;
  if (!state || state === next) return; // a free creation has no reservation
  const reversed = next === "reversed";
  need(state === (reversed ? "spent" : "reserved"), "Credit task already closed.", 409);
  const splits = (
    await db.query(
      `select h.*,b.blocked,b.withdrawn from money_holds h join money_batches b on h.batch_id=b.id
      where h.user_id=$1 and h.task_id=$2 order by b.id for update of b`,
      [user, task],
    )
  ).rows;
  for (const row of splits) {
    if (reversed && (row.withdrawn || row.blocked)) {
      await issue(
        db,
        "credit-review-" + task + "-" + row.batch_id,
        "Credit return requires manual review after a refund.",
        row.batch_id,
      );
      continue;
    }
    await move(
      db,
      user,
      row.batch_id,
      task,
      next,
      reversed ? "spent" : "reserved",
      next === "spent" ? "spent" : row.blocked ? "frozen" : "available",
      row.points,
    );
  }
  await db.query("update money_jobs set state=$3 where user_id=$1 and task_id=$2", [user, task, next]);
}
export const settle = (db: DB, user: string, task: string) => finish(db, user, task, "spent");
export const release = (db: DB, user: string, task: string) => finish(db, user, task, "released");
export const reverseSpend = (db: DB, user: string, task: string) => finish(db, user, task, "reversed");

export async function freeze(db: DB, payment: string, ref: string, user: string, flag: boolean, revoke = 0) {
  await lockWallet(db, user);
  const row = (
    await db.query("select * from money_batches where id=$1 and user_id=$2 for update", [payment, user])
  ).rows[0];
  if (!row) return;
  if (flag) {
    if (row.available) await move(db, user, payment, ref, "freeze", "available", "frozen", row.available);
  } else {
    // A refund failure must not release a separate ledger quarantine.
    await db.query(
      `update money_batches set blocked=exists(select 1 from money_exceptions
      where id='ledger-'||$1 and closed_at is null) where id=$1`,
      [payment],
    );
    need(row.frozen >= revoke, "Cannot withdraw more than the frozen credits.", 409);
    if (revoke) await move(db, user, payment, ref, "withdraw", "frozen", "withdrawn", revoke);
    if (row.frozen > revoke)
      await move(db, user, payment, ref, "unfreeze", "frozen", "available", row.frozen - revoke);
  }
  if (flag) await db.query("update money_batches set blocked=true where id=$1", [payment]);
  return row;
}
