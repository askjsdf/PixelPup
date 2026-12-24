import { id, need, tx, notify, hash, root, type DB, type User } from "./db";
import { timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { auditBalances, dailyBalanceCheck, resolveLedger } from "./moneyAudit";
import { grant, wallet, move, issue, lockWallet, freeze } from "./moneyLedger";
import { simulator, sandboxCall, type GatewayEvent, type Fault, type PayResult } from "./moneyProvider";
export { reserve, release, settle, reverseSpend, wallet } from "./moneyLedger";

function local() {
  need(process.env.PP_MODE === "local", "The simulation is not available here.", 403);
}
function checkOwner(u: User) {
  need(u.role === "owner", "Owner access required.", 403);
}
function key(v: unknown) {
  need(typeof v === "string" && v.length >= 4 && v.length <= 150, "A stable request reference is required.");
  return v;
}
function cents(n: number) {
  need(Number.isSafeInteger(n) && n > 0 && n < 2_000_000_000, "Invalid amount.");
  return n;
}
async function one(db: DB, sql: string, args: unknown[] = []) {
  return (await db.query(sql, args)).rows[0];
}
async function enabled(db: DB, kind: string) {
  const enabled = await one(db, "select * from money_controls where singleton");
  if (!enabled[kind]) return false;
  if (kind === "credits")
    return !!(await one(db, "select 1 from creative_skills where not paused and active>0 limit 1"));
  return true;
}
export async function createPayment(
  db: DB,
  userId: string,
  kind: "box" | "credits",
  ref: string,
  amount: number,
  gift: number,
  expires: Date,
): Promise<string> {
  local();
  need(await enabled(db, kind), "New checkouts are currently paused.", 409);
  const proposed = id();
  const { rows } = await db.query(
    `insert into money_payments(id,user_id,kind,ref,amount,points,expires_at) values($1,$2,$3,$4,$5,$6,$7) 
   on conflict(user_id,kind,ref) do nothing returning id`,
    [proposed, userId, kind, ref, cents(amount), gift, expires],
  );
  if (rows[0]) return proposed;
  const existing = await one(db, "select * from money_payments where user_id=$1 and kind=$2 and ref=$3", [
    userId,
    kind,
    ref,
  ]);
  need(existing?.amount === amount && existing.points === gift, "Checkout reference conflict.", 409);
  return existing.id;
}
async function payment(db: DB, key: string, lock = false, user?: string) {
  const p = await one(db, "select * from money_payments where id=$1" + (lock ? " for update" : ""), [key]);
  need(p && (!user || p.user_id === user), "Payment not found.", 404);
  return p;
}
async function totals(db: DB, receipt: string) {
  const t = await one(
    db,
    `select coalesce(sum(amount) filter(where state='succeeded'),0)::int as refunded,
     coalesce(sum(amount) filter(where state in ('pending','requested')),0)::int as held
     from money_refunds where receipt_id=$1`,
    [receipt],
  );
  return { refunded: t.refunded as number, inFlight: t.held as number };
}
export async function paymentState(db: DB, paymentId: string) {
  const p = await payment(db, paymentId);
  const dispute = p.accepted
    ? (await one(db, "select dispute from money_receipts where id=$1", [p.accepted]))?.dispute
    : "none";
  return { status: p.status, dispute, amount: p.amount as number, ...(await totals(db, p.accepted)) };
}
export async function closePayment(db: DB, paymentId: string) {
  const p = await payment(db, paymentId, true);
  need(
    !p.accepted && ["open", "closed"].includes(p.status),
    "Check the pending payment before cancelling.",
    409,
  );
  await db.query("update money_payments set status='closed' where id=$1", [paymentId]);
}
async function acquire(db: DB, paymentId: string, user: string, result: string) {
  const candidate = await payment(db, paymentId, false, user);
  if (candidate.status !== "open") return;
  if (candidate.kind === "box")
    need(await (await import("./commerce")).canPayBox(db, candidate.ref), "This box needs a new quote.", 409);
  const p = await payment(db, paymentId, true, user);
  if (p.status !== "open") return;
  need(await enabled(db, p.kind), "New checkouts are currently paused.", 409);
  need(p.expires_at.getTime() > Date.now(), "Your quote expired. Request a new one.", 409);
  const attempt = id();
  await db.query("insert into money_attempts(id,payment_id,outcome) values($1,$2,$3)", [
    attempt,
    p.id,
    result,
  ]);
  await db.query("update money_payments set status='pending' where id=$1", [p.id]);
  return { attempt, amount: p.amount };
}

async function applyCharge(db: DB, e: GatewayEvent) {
  const candidate = await one(
    db,
    "select p.* from money_payments p join money_attempts a on a.payment_id=p.id where a.id=$1",
    [e.attempt],
  );
  if (!candidate) return issue(db, e.id, "Unknown merchant attempt.");
  // Lock real orders before payment rows. Only call the domain once its quote and receipt agree.
  if (candidate.kind === "box")
    await db.query("select id from pp_box_orders where id=$1 for update", [candidate.ref]);
  const p = await payment(db, candidate.id, true);
  const attempt = await one(db, "select * from money_attempts where id=$1 for update", [e.attempt]);
  if (e.status === "pending") return;
  if (e.status !== "success") {
    if (attempt.status === "pending") {
      await db.query("update money_attempts set status=$2 where id=$1", [attempt.id, e.status]);
      await db.query(
        "update money_payments set status='open',checked_at=now() where id=$1 and status='pending'",
        [p.id],
      );
    }
    return;
  }
  if (await one(db, "select id from money_receipts where id=$1", [e.id])) return;
  const paid = new Date(e.timestamp);
  const valid =
    !p.accepted &&
    attempt.status === "pending" &&
    p.status === "pending" &&
    p.amount === e.amount &&
    p.currency === e.currency &&
    paid.getTime() < p.expires_at.getTime() &&
    paid.getTime() >= attempt.created_at.getTime() - 1000 &&
    paid.getTime() <= Date.now() + 10000;
  const accepted =
    valid &&
    (p.kind === "credits" || (await (await import("./commerce")).confirmBoxPayment(db, p.ref, paid)));
  const decision = accepted ? "accepted" : p.accepted ? "duplicate" : "review";
  await db.query(
    "insert into money_receipts(id,attempt_id,payment_id,amount,currency,paid_at,decision) values($1,$2,$3,$4,$5,$6,$7)",
    [e.id, e.attempt, p.id, e.amount, e.currency, paid, decision],
  );
  await db.query("update money_attempts set status='success' where id=$1", [attempt.id]);
  if (!accepted) {
    if (!p.accepted)
      await db.query("update money_payments set status='review',checked_at=now() where id=$1", [p.id]);
    await issue(
      db,
      "receipt-" + e.id,
      decision === "duplicate"
        ? "Extra receipt. Refund this charge only."
        : "Amount, currency, quote or supply requires review.",
      p.id,
    );
    return;
  }
  await db.query(
    "update money_payments set accepted=$2,paid_at=$3,status='paid',checked_at=now() where id=$1",
    [p.id, e.id, paid],
  );
  await grant(db, p.user_id, p.id, p.kind, p.points);
  await notify(
    db,
    p.user_id,
    "payment",
    p.kind === "box"
      ? `[Simulation] Box payment confirmed. +${p.points} credits.`
      : `[Simulation] +${p.points} credits are ready to use.`,
    "/pay/?id=" + p.id,
  );
}

export async function requestRefund(
  db: DB,
  paymentId: string,
  amount: number,
  reason: string,
  requestKey: string,
  extraReceipt?: string,
) {
  const p = await payment(db, paymentId, true);
  const receipt = extraReceipt || p.accepted;
  const row = await one(db, "select * from money_receipts where id=$1 and payment_id=$2 for update", [
    receipt,
    p.id,
  ]);
  need(row && (!extraReceipt || row.decision !== "accepted"), "Select a valid receipt.", 409);
  const ref = p.id + ":" + key(requestKey);
  const prior = await one(db, "select * from money_refunds where request_key=$1", [ref]);
  if (prior) {
    need(prior.amount === amount && prior.receipt_id === receipt, "Refund reference conflict.", 409);
    return prior.id as string;
  }
  const { refunded, inFlight } = await totals(db, receipt);
  need(row.dispute === "none" || row.dispute === "won", "Resolve the dispute first.", 409);
  need(
    !inFlight && cents(amount) <= row.amount - refunded,
    "Refund exceeds the remaining amount or another refund is pending.",
    409,
  );
  need(typeof reason === "string" && reason.trim() && reason.length <= 800, "Describe what happened.");
  const rid = id();
  await db.query(
    `insert into money_refunds(id,payment_id,user_id,receipt_id,amount,reason,request_key) values($1,$2,$3,$4,$5,$6,$7)`,
    [rid, p.id, p.user_id, receipt, amount, reason, ref],
  );
  if (!extraReceipt && (p.kind === "credits" || amount + refunded === p.amount))
    await freeze(db, p.id, rid, p.user_id, true);
  return rid;
}

async function prepareRefund(db: DB, user: User, d: any) {
  const r = await one(db, "select * from money_refunds where id=$1", [d.id]);
  need(r, "No refund request.", 404);
  const p = await payment(db, r.payment_id, true);
  const state = await one(db, "select * from money_refunds where id=$1 for update", [r.id]);
  if (state.state !== "requested") return;
  const original = p.accepted === r.receipt_id;
  if (original) await lockWallet(db, p.user_id);
  const batch = original ? await one(db, "select * from money_batches where id=$1 for update", [p.id]) : null;
  const memo = String(d.memo || "")
    .trim()
    .slice(0, 300);
  need(memo, "A decision note is required.");
  if (d.reject === true) {
    if (batch?.blocked) await freeze(db, p.id, r.id, p.user_id, false);
    await db.query(
      "update money_refunds set state='declined',updated_at=now(),actor=$2,memo=$3 where id=$1",
      [r.id, user.id, memo],
    );
    await notify(db, r.user_id, "refund", "[Simulation] Refund request declined.", "/pay/?id=" + p.id);
    return;
  }
  need(!batch?.reserved || !batch.blocked, "Wait for active creation holds to settle.", 409);
  const revoke = Number(d.revoke ?? batch?.frozen ?? 0);
  need(
    Number.isInteger(revoke) && revoke >= 0 && revoke <= (batch?.frozen || 0),
    "Check credits to withdraw.",
  );
  if (p.kind === "box" && original)
    need(revoke === (batch?.frozen || 0), "Withdraw unused gifts from this order only.");
  const result = String(d.outcome || "success");
  need(["pending", "decline", "success"].includes(result), "Invalid refund result.");
  await db.query(
    "update money_refunds set state='pending',revoke=$2,actor=$3,memo=$4,outcome=$5,updated_at=now() where id=$1",
    [r.id, revoke, user.id, memo, result],
  );
  return { rid: r.id, receipt: r.receipt_id, amount: r.amount, result: result as PayResult };
}
async function applyRefund(db: DB, e: GatewayEvent) {
  const candidate = await one(db, "select payment_id from money_refunds where id=$1", [e.attempt]);
  if (!candidate) return issue(db, e.id, "Unknown refund result.");
  const p = await payment(db, candidate.payment_id, true);
  const r = await one(db, "select * from money_refunds where id=$1 for update", [e.attempt]);
  if (e.status === "pending") return;
  const origin = await one(db, "select currency from money_receipts where id=$1", [r.receipt_id]);
  if (r.receipt_id !== e.receipt || r.amount !== e.amount || e.currency !== origin?.currency)
    return issue(db, e.id, "Refund amount mismatch.", p.id);
  const success = e.status === "success";
  if (r.state !== "pending") {
    if ((r.state === "succeeded") !== success) await issue(db, e.id, "Conflicting refund results.", p.id);
    return;
  }
  const original = p.accepted === r.receipt_id;
  await db.query("update money_refunds set state=$2,updated_at=now() where id=$1", [
    r.id,
    success ? "succeeded" : "failed",
  ]);
  if (original) {
    const { refunded } = await totals(db, r.receipt_id);
    const row = await freeze(db, p.id, r.id, p.user_id, false, success ? r.revoke : 0);
    if (success) {
      if (row?.spent && refunded === p.amount)
        await issue(db, "spent-" + r.id, "Used credits on a refunded purchase. Review only.", p.id);
      await db.query("update money_payments set status=$2 where id=$1", [
        p.id,
        refunded === p.amount ? "refunded" : "partial",
      ]);
    }
  } else if (success) {
    if (!p.accepted) {
      await db.query(
        `update money_payments set status='closed',checked_at=now() where id=$1 and status='review'
       and not exists (select 1 from money_receipts c where c.payment_id=$1 and c.amount>
        coalesce((select sum(amount) from money_refunds f where f.receipt_id=c.id and f.state='succeeded'),0))`,
        [p.id],
      );
    }
    await db.query(
      "update money_exceptions set closed_at=now(),resolution='Returned to source' where id=$1",
      ["receipt-" + r.receipt_id],
    );
  }
  await notify(
    db,
    r.user_id,
    "refund",
    success ? "[Simulation] Refund confirmed." : "[Simulation] Refund failed. Contact support.",
    "/pay/?id=" + p.id,
  );
}

// Persist first. A crash before processing leaves the durable inbox available for replay.
async function reconcile(e: GatewayEvent) {
  await tx(async (db) => {
    await db.query(
      "insert into money_events(id,external_id,payload) values($1,$2,$3) on conflict do nothing",
      [e.eventId, e.id, e],
    );
  });
  return processEvent(e.eventId);
}
async function processEvent(eventId: string) {
  await tx(async (db) => {
    const row = await one(db, "select * from money_events where id=$1 and processed_at is null for update", [
      eventId,
    ]);
    if (!row) return;
    const e = row.payload as GatewayEvent;
    if (e.env !== "sandbox" || e.merchant !== "pixelpup-local")
      await issue(db, "invalid-" + e.eventId, "Merchant or environment mismatch.");
    else if (e.kind === "charge") await applyCharge(db, e);
    else if (e.kind === "refund") await applyRefund(db, e);
    else if (e.kind === "chargeback") {
      const r = await one(db, "select * from money_receipts where id=$1", [e.receipt]);
      const valid =
        r &&
        r.dispute === "lost" &&
        r.currency === e.currency &&
        e.status === "success" &&
        e.amount === r.amount - (await totals(db, r.id)).refunded;
      if (!valid) await issue(db, e.id, "Chargeback mismatch. Review before settlement.", r?.payment_id);
    }
    await db.query("update money_events set processed_at=now() where id=$1", [eventId]);
  });
}

// The receipt row is the durable loss instruction. Its gateway key is stable even if
// a crash happens after the channel books a chargeback and before the local ack.
async function postLosses() {
  const rows = await tx(
    async (db) =>
      (
        await db.query(`select c.id,c.amount-coalesce(sum(f.amount) filter(where f.state='succeeded'),0)::int as loss
   from money_receipts c left join money_refunds f on f.receipt_id=c.id where c.dispute='lost' and not exists
    (select 1 from money_events e where e.payload->>'kind'='chargeback' and e.payload->>'receipt'=c.id and e.processed_at is not null)
   group by c.id limit 100`)
      ).rows,
  );
  for (const r of rows) await reconcile(await simulator.chargeback(r.id, r.loss));
}

async function lookup(attempt: string) {
  const events = await simulator.lookup(attempt);
  for (const e of events) await reconcile(e);
  await tx(async (db) => {
    await db.query(
      "update money_payments set checked_at=now() where id=(select payment_id from money_attempts where id=$1)",
      [attempt],
    );
  });
}
async function collect(p: string) {
  const attempts = await tx(
    async (db) =>
      (
        await db.query(
          `select id from money_attempts where payment_id=$1 and status='pending'
  union all select id from money_refunds where payment_id=$1 and state='pending'`,
          [p],
        )
      ).rows,
  );
  for (const row of attempts) await lookup(row.id);
}
export async function moneyTick() {
  local();
  await tx(dailyBalanceCheck);
  const waiting = await tx(
    async (db) =>
      (await db.query("select id from money_events where processed_at is null order by received_at limit 50"))
        .rows,
  );
  for (const e of waiting) await processEvent(e.id);
  await postLosses();
  const incoming = await sandboxCall<GatewayEvent[]>("next");
  for (const e of incoming) {
    await reconcile(e);
    await sandboxCall("ack", { id: e.eventId });
  }
  const due = await tx(
    async (db) =>
      (
        await db.query(`select id,payment_id,outcome,created_at,checks,false as refund from money_attempts where status='pending' and next_check<=now()
  union all select id,payment_id,outcome,created_at,0,true from money_refunds where state='pending' and next_check<=now() order by created_at limit 30`)
      ).rows,
  );
  for (const row of due) {
    const events = await simulator.lookup(row.id);
    // The local simulator guarantees that resubmission with the same ID returns the same transfer.
    if (!events.length) {
      const r = await tx((db) =>
        one(
          db,
          row.refund ? "select * from money_refunds where id=$1" : "select * from money_payments where id=$1",
          [row.refund ? row.id : row.payment_id],
        ),
      );
      if (row.refund) events.push(await simulator.refund(row.id, r.receipt_id, r.amount, row.outcome));
      else events.push(await simulator.charge(row.id, r.amount, row.outcome));
    }
    for (const e of events) await reconcile(e);
    await tx(async (db) => {
      if (row.refund)
        await db.query("update money_refunds set next_check=now()+interval '1 minute' where id=$1", [row.id]);
      else {
        await db.query(
          "update money_attempts set checks=checks+1,next_check=now()+($2 * interval '1 minute') where id=$1",
          [row.id, [1, 5, 15, 60][Math.min(row.checks, 3)]],
        );
        await db.query("update money_payments set checked_at=now() where id=$1", [row.payment_id]);
      }
      if (Date.now() - row.created_at.getTime() >= 900000 && events.some((e) => e.status === "pending"))
        await issue(db, "timeout-" + row.id, "Payment pending for over 15 minutes.", row.payment_id);
    });
  }
}

async function detail(db: DB, user: User, ref: string) {
  const p = await payment(db, ref, false, user.id);
  const refunds = (
    await db.query(
      "select r.id,r.amount,r.state,r.created_at,c.currency from money_refunds r join money_receipts c on c.id=r.receipt_id where r.payment_id=$1 order by r.created_at desc",
      [ref],
    )
  ).rows;
  const attempts = (
    await db.query(
      "select id,status,created_at from money_attempts where payment_id=$1 order by created_at desc",
      [ref],
    )
  ).rows;
  const signature =
    p.kind === "box"
      ? await one(db, "select id,version,doc from pp_box_signatures where order_id=$1 and version=1", [p.ref])
      : null;
  const box = signature && {
    id: signature.id,
    tier: signature.doc.proofs?.config?.box?.name || signature.doc.design.tier,
    version: signature.version,
    city: signature.doc.address.city,
    state: signature.doc.address.state,
    amounts: signature.doc.amounts,
    terms: signature.doc.terms,
  };
  return {
    ...p,
    box,
    owner: user.role === "owner",
    attempts,
    refunds,
    ...(await paymentState(db, p.id)),
    enabled: await enabled(db, p.kind),
    wallet: await wallet(db, user.id),
  };
}

async function history(db: DB, user: User, data: any) {
  const page = Number.isInteger(data.page) && data.page >= 0 && data.page < 10000 ? data.page : 0;
  const filter = String(data.search || "").slice(0, 130);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(data.day) ? data.day : null;
  const source = ["box", "credits", "manual"].includes(data.source) ? data.source : null;
  const moves = (
    await db.query(
      `select m.*,b.source,p.ref from money_moves m join money_batches b on b.id=m.batch_id left join money_payments p on p.id=m.batch_id
   where m.user_id=$1 and ($2::date is null or (m.created_at at time zone 'UTC')::date=$2)
   and ($3::text is null or b.source=$3) and position(lower($4) in lower(m.reference||' '||m.batch_id||' '||coalesce(p.ref,'')||' '||m.action))>0
   order by m.serial desc limit 21 offset $5`,
      [user.id, date, source, filter, page * 20],
    )
  ).rows;
  const payments = (
    await db.query(
      "select * from money_payments where user_id=$1 order by created_at desc limit 21 offset $2",
      [user.id, page * 20],
    )
  ).rows;
  const offers = await db.query(
    `select s.kind,(v.recipe->>'points')::int points from creative_skills s join creative_versions v
   on s.kind=v.kind and v.version=case when $1=any(s.audience) and s.candidate is not null then s.candidate else s.active end
   where not s.paused`,
    [user.email.toLowerCase()],
  );
  const costs = Object.fromEntries(offers.rows.map((o) => [o.kind, o.points]));
  return {
    ...(await wallet(db, user.id)),
    enabled: offers.rows.length > 0 && (await enabled(db, "credits")),
    payments,
    moves,
    page,
    costs,
  };
}

async function statement(u: User, day: string, variant: string) {
  need(
    /^\d{4}-\d{2}-\d{2}$/.test(day) && ["regular", "short", "missing"].includes(variant),
    "Select a UTC date.",
  );
  await postLosses();
  const report = await simulator.statement(day, variant);
  return tx(async (db) => {
    const prior = await one(db, "select * from money_statements where id=$1", [report.id]);
    const internal = (
      await db.query(
        `select id,amount,currency from money_receipts where (paid_at at time zone 'UTC')::date=$1
    union all select external_id,-(payload->>'amount')::integer,payload->>'currency' from money_events
    where payload->>'kind' in ('refund','chargeback') and payload->>'status'='success' and processed_at is not null and left(payload->>'timestamp',10)=to_char($1::date,'YYYY-MM-DD')`,
        [day],
      )
    ).rows;
    const distinct = new Map(internal.map((r) => [r.id, r]));
    const gaps: string[] = [];
    let captured = 0,
      refunded = 0,
      loss = 0;
    for (const e of report.rows) {
      const own = distinct.get(e.id);
      const value = e.kind === "charge" ? e.amount : -e.amount;
      if (!own || own.amount !== value || own.currency !== e.currency || e.currency !== "USD")
        gaps.push(e.id);
      distinct.delete(e.id);
      if (e.currency !== "USD") continue;
      if (e.kind === "chargeback") loss += e.amount;
      else if (value > 0) captured += value;
      else refunded -= value;
    }
    gaps.push(...distinct.keys());
    const expected = captured - refunded - loss - report.fee;
    const daily = await one(
      db,
      `select coalesce(sum(r.amount) filter(where p.kind='box'),0)::int as boxes,
    coalesce(sum(r.amount) filter(where p.kind='credits'),0)::int as credits,
    coalesce(sum(r.amount) filter(where r.decision<>'accepted'),0)::int as other
    from money_receipts r join money_payments p on p.id=r.payment_id where r.currency='USD' and (r.paid_at at time zone 'UTC')::date=$1`,
      [day],
    );
    const ledger = (
      await db.query(
        `select b.source,coalesce(sum(m.points) filter(where m.from_bucket='issued'),0)::int issued,
    coalesce(sum(m.points) filter(where m.to_bucket='spent'),0)::int as used,
    coalesce(sum(m.points) filter(where m.to_bucket='withdrawn'),0)::int as withdrawn,
    coalesce(sum(m.points) filter(where m.from_bucket='spent'),0)::int as returned
    from money_moves m join money_batches b on b.id=m.batch_id where (m.created_at at time zone 'UTC')::date=$1 group by b.source`,
        [day],
      )
    ).rows;
    const summary = {
      daily,
      ledger,
      captured,
      refunded,
      loss,
      fee: report.fee,
      paid: report.paid,
      expected,
      difference: expected - report.paid,
      gaps,
      variant,
      count: report.rows.length,
    };
    if (!prior)
      await db.query(
        "insert into money_statements(id,day,statement,report,actor) values($1,$2,$3,$4,$5) on conflict do nothing",
        [report.id, day, report, summary, u.id],
      );
    if (gaps.length || summary.difference)
      await issue(
        db,
        "report-" + report.id,
        `Settlement discrepancy • ${day} • ${gaps.length} unmatched, ${summary.difference} cents.`,
      );
    return prior?.report ?? summary;
  });
}

async function admin(db: DB, data: any) {
  const filter = String(data.search || "").slice(0, 130);
  const rows = async (q: string, args: any[] = []) => (await db.query(q, args)).rows;
  return {
    controls: await one(db, "select * from money_controls"),
    payments: await rows(
      `select p.*,u.email,a.id as attempt from money_payments p join users u on u.id=p.user_id
      left join lateral (select id from money_attempts where payment_id=p.id order by created_at desc limit 1) a on true
      where position(lower($1) in lower(u.email||' '||p.user_id||' '||p.id||' '||p.ref))>0 order by p.created_at desc limit 40`,
      [filter],
    ),
    receipts: await rows(
      `select r.*,coalesce(sum(f.amount) filter(where f.state='succeeded'),0)::int as refunded,
      coalesce(sum(f.amount) filter(where f.state in ('requested','pending')),0)::int as in_flight from money_receipts r 
      join money_payments p on p.id=r.payment_id join users u on u.id=p.user_id left join money_refunds f on f.receipt_id=r.id
      where position(lower($1) in lower(u.email||' '||p.user_id||' '||p.id||' '||p.ref||' '||r.id))>0
      group by r.id order by r.created_at desc limit 40`,
      [filter],
    ),
    refunds:
      await rows(`select r.*,case when p.accepted=r.receipt_id then coalesce(b.frozen,0) else 0 end as frozen,
    b.reserved,b.spent,p.kind,c.currency from money_refunds r join money_receipts c on c.id=r.receipt_id join money_payments p on p.id=r.payment_id left join money_batches b on b.id=p.id
    order by r.state in ('requested','pending') desc,r.created_at desc limit 50`),
    issues: await rows(
      "select * from money_exceptions order by closed_at nulls first,created_at desc limit 50",
    ),
    batches: await rows(
      `select b.*,u.email from money_batches b join users u on u.id=b.user_id where position(lower($1) in lower(u.email||' '||b.user_id||' '||b.id))>0 or exists(select 1 from money_moves m where m.batch_id=b.id and position(lower($1) in lower(m.reference))>0) order by b.created_at desc limit 50`,
      [filter],
    ),
    moves: await rows(
      `select m.*,b.source,u.email from money_moves m join money_batches b on b.id=m.batch_id join users u on u.id=m.user_id
      where position(lower($1) in lower(u.email||' '||m.user_id||' '||m.batch_id||' '||m.reference))>0 order by serial desc limit 50`,
      [filter],
    ),
    statements: await rows(
      "select id,day::text,report,created_at from money_statements order by created_at desc limit 20",
    ),
    actions: await rows("select * from money_actions order by created_at desc limit 20"),
  };
}
async function logAction(db: DB, u: User, action: string, d: any) {
  await db.query("insert into money_actions(id,actor,action,object_id,reason) values($1,$2,$3,$4,$5)", [
    id(),
    u.id,
    action,
    String(d.id || d.day || d.kind || "").slice(0, 180),
    String(d.memo || d.fault || d.reason || "").slice(0, 300),
  ]);
}
export async function money(op: string, d: any, u: User): Promise<any> {
  local();
  if (op === "money.buy") {
    return tx(async (db) => ({
      id: await createPayment(db, u.id, "credits", key(d.key), 1200, 12, new Date(Date.now() + 1_800_000)),
    }));
  }
  if (op === "money.history") return tx((db) => history(db, u, d));
  if (op === "money.get") return tx((db) => detail(db, u, key(d.id)));
  if (op === "money.cancel")
    return tx(async (db) => {
      const p = await payment(db, key(d.id), false, u.id);
      need(p.kind === "credits", "Use your box order to cancel.");
      await closePayment(db, p.id);
      return detail(db, u, p.id);
    });
  if (op === "money.pay") {
    const { outcome, fault } = d;
    need(["pending", "success", "decline", "cancel"].includes(outcome), "Invalid simulation choice.");
    if (fault) {
      checkOwner(u);
      need(["drop", "delay", "wrongCurrency", "wrongAmount", "late"].includes(fault), "Invalid simulation.");
    }
    const selected = await tx((db) => acquire(db, key(d.id), u.id, outcome));
    if (selected) {
      const result = await simulator.charge(selected.attempt, selected.amount, outcome, fault as Fault);
      if (fault !== "drop" && fault !== "delay") await reconcile(result);
    }
    return tx((db) => detail(db, u, d.id));
  }
  if (op === "money.sync") {
    await tx((db) => payment(db, key(d.id), false, u.id));
    await collect(d.id);
    return tx((db) => detail(db, u, d.id));
  }
  if (op === "money.appeal") {
    return tx(async (db) => {
      need(/^\d{1,18}$/.test(d.serial), "Invalid movement.");
      const m = await one(db, "select * from money_moves where user_id=$1 and serial=$2", [u.id, d.serial]);
      need(
        m && typeof d.reason === "string" && d.reason.trim().length >= 4,
        "Select a movement and describe your concern.",
      );
      await issue(
        db,
        "appeal-" + m.serial,
        "Credit appeal " + m.reference + " • " + d.reason.trim().slice(0, 450),
        m.batch_id,
      );
      return { ok: true };
    });
  }
  if (op === "money.request") {
    return tx(async (db) => {
      const p = await payment(db, key(d.id), false, u.id);
      need(p.kind === "credits", "Use box support to refund merchandise.");
      return { id: await requestRefund(db, p.id, cents(d.amount), d.reason, key(d.key)) };
    });
  }
  checkOwner(u);
  if (op === "money.admin") return tx((db) => admin(db, d));
  if (op === "money.adjust") {
    const credential = (await readFile(join(root, "staff.key"), "utf8")).trim();
    need(
      credential &&
        timingSafeEqual(Buffer.from(hash(String(d.credential || ""))), Buffer.from(hash(credential))),
      "Verify the staff key before making adjustments.",
      403,
    );
  }
  if (op === "money.statement") return statement(u, d.day, d.variant);
  if (op === "money.decide") {
    const sent = await tx(async (db) => {
      await logAction(db, u, op, d);
      return prepareRefund(db, u, d);
    });
    if (sent) await reconcile(await simulator.refund(sent.rid, sent.receipt, sent.amount, sent.result));
    return { ok: true };
  }
  if (op === "money.fault") {
    need(["duplicate", "replay", "resolve", "fail", "stale", "query"].includes(d.fault), "Unsupported test.");
    await tx(async (db) => {
      need(
        await one(
          db,
          "select id from money_attempts where id=$1 union all select id from money_refunds where id=$1",
          [key(d.id)],
        ),
        "No transfer.",
      );
      await logAction(db, u, op, d);
    });
    if (d.fault === "query") await lookup(d.id);
    else await reconcile(await sandboxCall<GatewayEvent>("fault", { attempt: d.id, fault: d.fault }));
    return { ok: true };
  }
  return tx(async (db) => {
    await logAction(db, u, op, d);
    if (op === "money.audit") return auditBalances(db);
    if (op === "money.returnExtra") {
      const r = await one(db, "select * from money_receipts where id=$1", [key(d.id)]);
      need(r && r.decision !== "accepted", "No extra charge.");
      return {
        id: await requestRefund(
          db,
          r.payment_id,
          r.amount,
          "Unmatched or duplicate receipt",
          key(d.key),
          r.id,
        ),
      };
    }
    if (op === "money.dispute") {
      const r = await one(db, "select * from money_receipts where id=$1", [key(d.id)]);
      need(r && typeof d.memo === "string" && d.memo.trim(), "Add evidence and a reason.");
      const p = await payment(db, r.payment_id, true);
      const current = await one(db, "select * from money_receipts where id=$1 for update", [r.id]);
      const { refunded, inFlight } = await totals(db, r.id);
      need(!inFlight && refunded < r.amount, "Refund in progress or already returned.");
      const opening = d.decision === "open";
      need(
        opening
          ? current.dispute === "none"
          : current.dispute === "open" && ["lost", "won"].includes(d.decision),
        "Invalid dispute status.",
      );
      if (p.accepted === r.id) {
        await lockWallet(db, p.user_id);
        const b = await one(db, "select * from money_batches where id=$1", [p.id]);
        if (!opening) need(!b?.reserved, "Resolve active holds first.");
        await freeze(db, p.id, r.id, p.user_id, opening, d.decision === "lost" ? b?.frozen || 0 : 0);
        if (d.decision === "lost" && b?.spent)
          await issue(
            db,
            "disputed-credits-" + r.id,
            "Used credits remain after a lost dispute. Review without debiting another purchase.",
            p.id,
          );
      }
      await db.query("update money_receipts set dispute=$2 where id=$1", [r.id, d.decision]);
      if (opening)
        await issue(
          db,
          "dispute-" + r.id,
          `Disputed ${r.amount - refunded} cents. Review original evidence.`,
          p.id,
        );
      else
        await db.query("update money_exceptions set closed_at=now(),actor=$2,resolution=$3 where id=$1", [
          "dispute-" + r.id,
          u.id,
          d.decision + ": " + d.memo.slice(0, 250),
        ]);
      return { ok: true };
    }
    if (op === "money.control") {
      need(["credits", "box"].includes(d.kind) && typeof d.enabled === "boolean", "Invalid channel.");
      await db.query(
        "update money_controls set " +
          (d.kind === "box" ? "box" : "credits") +
          "=$1,changed_at=now(),actor=$2",
        [d.enabled, u.id],
      );
      return { ok: true };
    }
    if (op === "money.adjust") {
      const memo = String(d.memo || "").trim(),
        delta = Number(d.delta);
      need(
        memo.length >= 4 && Number.isSafeInteger(delta) && delta !== 0 && Math.abs(delta) <= 1000,
        "Check the adjustment.",
      );
      const b = await one(db, "select * from money_batches where id=$1", [key(d.id)]);
      need(b, "Missing source batch.");
      await lockWallet(db, b.user_id);
      const ref = "adjust-" + key(d.key);
      const old = await one(db, "select * from money_moves where reference=$1", [ref]);
      if (old)
        need(
          old.user_id === b.user_id &&
            old.points === Math.abs(delta) &&
            old.batch_id === (delta > 0 ? ref : b.id),
          "Reference already used for a different adjustment.",
          409,
        );
      if (!old) {
        if (delta > 0) await grant(db, b.user_id, ref, "manual", delta);
        else {
          need(
            (await one(db, "select not blocked as allowed from money_batches where id=$1", [b.id])).allowed,
            "Source blocked.",
          );
          await move(db, b.user_id, b.id, ref, "adjustment", "available", "withdrawn", -delta);
        }
      }
      return wallet(db, b.user_id);
    }
    if (op === "money.resolve") {
      need(typeof d.memo === "string" && d.memo.trim(), "Add a resolution.");
      const ref = key(d.id),
        memo = d.memo.trim().slice(0, 300);
      if (ref.startsWith("ledger-")) await resolveLedger(db, u, ref, memo);
      else
        await db.query(
          "update money_exceptions set closed_at=now(),actor=$2,resolution=$3 where id=$1 and closed_at is null",
          [ref, u.id, memo],
        );
      return { ok: true };
    }
    need(false, "Unknown payment action.");
  });
}
