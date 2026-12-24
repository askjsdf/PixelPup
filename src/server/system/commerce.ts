import { attachDraft } from "./projects";
import { tx, id, need, RequestError, type DB, type User } from "./db";
import { createPayment, paymentState } from "./money";
import {
  validText,
  normalize,
  sources,
  proofsFor,
  copyMasters,
  units,
  allocate,
  digest,
  type Signed,
  type Proofs,
} from "./commercePrint";
import {
  activeCase,
  empty,
  record,
  enqueue,
  gate,
  signed,
  currentConfig,
  compatible,
  requireSupply,
  address,
  type Row,
} from "./commerceShared";
import { operations } from "./commerceOps";
export { commerceTick, commerceFile } from "./commerceWorker";

const terms =
  "PP-SIM-1 · A practice order only. No charge, production or shipment. Photos and trial artwork are licensed for this print run only. Digital originals are separate. Color, cut and placement may vary. Request changes before production. Once work begins, cancellation isn’t guaranteed. Report missing or damaged items through My orders.";
const boxDate = () => new Date(Date.now() + 30 * 60 * 1000);
const checkTime = (x: Date) =>
  need(x.getTime() > Date.now(), "The quote expired. Refresh your price and review the box again.", 409);
async function owned(db: DB, user: User, key: string, revision?: number) {
  const draft = (
    await db.query("select * from pp_box_drafts where id=$1 and user_id=$2 for update", [key, user.id])
  ).rows[0];
  need(draft, "Draft not found.", 404);
  if (revision !== undefined)
    need(
      draft.revision === revision,
      "Your draft changed on another device. Open the latest version or save a copy.",
      409,
    );
  return draft;
}
function ready(p: Proofs | undefined): asserts p is Proofs {
  need(
    p?.rows.length && p.rows.every((r) => !r.error),
    "Check all print areas and correct any issues first.",
    409,
  );
}
const summary = (p?: Proofs) => (p ? { name: p.name, rows: p.rows, config: p.config } : null);

async function save(db: DB, user: User, p: any) {
  const cfg = await currentConfig(db, p.body?.tier);
  const d = normalize(p.body, cfg);
  let update = !!p.id;
  if (p.id) {
    const prior = await owned(db, user, p.id, Number(p.revision));
    // Signed sources remain readable as the exact draft the buyer approved. A stale tab gets a copy.
    update = !(
      await db.query(
        "select 1 from pp_box_signatures s join pp_box_quotes q on q.id=s.quote_id where q.draft=$1 and q.revision=$2",
        [prior.id, prior.revision],
      )
    ).rowCount;
    need(prior.pet_id === d.pet && prior.tier === d.tier, "Save this pup or box as a separate draft.");
  }
  // Keep an outdated draft editable even when a source expires. Never use it to issue a proof.
  await sources(db, user.id, d, cfg);
  const result = update
    ? await db.query(
        "update pp_box_drafts set revision=revision+1,body=$2,proofs=null,updated_at=clock_timestamp() where id=$1 returning id,revision,updated_at",
        [p.id, d],
      )
    : await db.query(
        "insert into pp_box_drafts(id,user_id,pet_id,tier,revision,body) values($1,$2,$3,$4,1,$5) returning id,revision,updated_at",
        [id(), user.id, d.pet, d.tier, d],
      );
  await attachDraft(db,user,p,"box",result.rows[0].id);
  return result.rows[0];
}
async function proof(db: DB, user: User, p: any) {
  const draft = await owned(db, user, p.id, Number(p.revision));
  const cfg = await currentConfig(db, draft.tier);
  requireSupply(cfg, cfg);
  const result = await proofsFor(db, user.id, normalize(draft.body, cfg), cfg);
  const prior = await db.query(
    "select 1 from pp_box_signatures s join pp_box_quotes q on q.id=s.quote_id where q.draft=$1 and q.revision=$2",
    [draft.id, draft.revision],
  );
  need(!prior.rowCount, "This version was signed. Save a copy before reviewing again.", 409);
  await db.query("update pp_box_drafts set proofs=$1 where id=$2", [result, draft.id]);
  return summary(result);
}
async function quote(db: DB, user: User, p: any) {
  const draft = await owned(db, user, p.id, Number(p.revision));
  const proofs: Proofs = draft.proofs;
  ready(proofs);
  need(
    proofs.rows.every((r) => p.approvals?.[r.key] === r.hash),
    "Please check every side, including the back of your card.",
  );
  const cfg = await currentConfig(db, draft.tier);
  requireSupply(proofs.config, cfg);
  await sources(db, user.id, draft.body, cfg, proofs);
  const to = address(p.address);
  const replacement = typeof p.replace === "string" ? p.replace : "";
  const previous = (
    await db.query("select * from pp_box_quotes where draft=$1 and revision=$2", [draft.id, draft.revision])
  ).rows[0];
  if (previous) {
    const issued = await db.query("select id from pp_box_signatures where quote_id=$1", [previous.id]);
    need(!issued.rowCount, "You’ve already signed this box. Check My orders, or save a new copy.", 409);
    if (
      previous.expires_at.getTime() > Date.now() &&
      digest(previous.address) === digest(to) &&
      previous.amounts.replace === replacement &&
      previous.amounts.approval === digest([draft.body, proofs])
    )
      return { ...previous, terms };
    await db.query("update pp_box_drafts set revision=revision+1,updated_at=clock_timestamp() where id=$1", [
      draft.id,
    ]);
    draft.revision++;
  }
  const price = cfg.box.price,
    shipping = 995,
    tax = 400,
    total = price + shipping + tax;
  const amounts = {
    approval: digest([draft.body, proofs]),
    price,
    shipping,
    tax,
    total,
    gift: cfg.box.gift,
    currency: "USD",
    priceVersion: cfg.box.priceVersion,
    route: "Practice Ground · 2–4 days to make, 3–5 days in transit",
    replace: replacement,
    shares: allocate(price + tax, units(cfg.skus)),
  };
  if (replacement) {
    const { row } = await gate(db, replacement);
    need(
      row.user_id === user.id && activeCase(row)?.status === "resign" && row.pet_id === draft.pet_id,
      "Open an approved change from My orders.",
      409,
    );
    const old = await signed(db, row);
    need(
      old.design.tier === draft.tier && old.amounts.total === total && old.amounts.gift === amounts.gift,
      "This changes the price or benefits. Ask us about cancellation before ordering again.",
      409,
    );
    need(digest(row.data.address) === digest(to), "Request a separate change for this address.");
  }
  const q = await db.query(
    "insert into pp_box_quotes(id,draft,revision,user_id,address,amounts,expires_at) values($1,$2,$3,$4,$5,$6,$7) returning *",
    [id(), draft.id, draft.revision, user.id, to, amounts, boxDate()],
  );
  return { ...q.rows[0], terms };
}
async function sign(db: DB, user: User, p: any) {
  need(p.agree === true, "Review the artwork and accept the terms to continue.");
  const q = (
    await db.query("select * from pp_box_quotes where id=$1 and user_id=$2 for update", [p.quote, user.id])
  ).rows[0];
  need(q, "Get your price before signing.", 404);
  const done = await db.query(
    "select o.id,o.payment,s.version from pp_box_signatures s join pp_box_orders o on o.id=s.order_id where s.quote_id=$1",
    [q.id],
  );
  if (done.rowCount) return done.rows[0];
  checkTime(q.expires_at);
  const draft = await owned(db, user, q.draft, q.revision);
  const proofs: Proofs = draft.proofs;
  ready(proofs);
  const cfg = await currentConfig(db, draft.tier);
  requireSupply(proofs.config, cfg);
  need(
    q.amounts.approval === digest([draft.body, proofs]),
    "The reviewed artwork changed. Please review all sides and get a fresh quote.",
    409,
  );
  const files = await copyMasters(db, user.id, draft.body, proofs);
  const doc: Signed = { proofs, files, design: draft.body, address: q.address, amounts: q.amounts, terms };
  let row: Row;
  if (q.amounts.replace) {
    const prior = await gate(db, q.amounts.replace);
    row = prior.row;
    const change = activeCase(row);
    const balance = await paymentState(db, row.payment);
    need(
      row.user_id === user.id &&
        row.pet_id === draft.pet_id &&
        row.total === q.amounts.total &&
        prior.doc.design.tier === draft.tier &&
        change?.status === "resign" &&
        !row.data.current.pickedUp &&
        digest(row.data.address) === digest(q.address) &&
        balance.status === "paid" &&
        !balance.inFlight,
      "Your change is on hold. Check the order.",
      409,
    );
    row.data.tracking.push(row.data.current);
    row.data.current = empty();
    row.revision++;
    row.stage = "review";
    change.status = "closed";
    row.data.hold = "";
    await enqueue(db, row);
  } else {
    const orderId = id();
    const payment = await createPayment(
      db,
      user.id,
      "box",
      orderId,
      q.amounts.total,
      q.amounts.gift,
      q.expires_at,
    );
    const data = { address: q.address, tracking: [], current: empty(), cases: [], owner: "" };
    row = (
      await db.query(
        "insert into pp_box_orders(id,user_id,pet_id,payment,total,stage,data) values($1,$2,$3,$4,$5,'awaiting',$6) returning *",
        [orderId, user.id, draft.pet_id, payment, q.amounts.total, data],
      )
    ).rows[0];
  }
  checkTime(q.expires_at);
  await db.query(
    "insert into pp_box_signatures(id,order_id,quote_id,signer,version,doc,digest) values($1,$2,$3,$4,$5,$6,$7)",
    [id(), row.id, q.id, user.id, row.revision, doc, digest(doc)],
  );
  // Only the exact version the buyer signed is approved for printing.
  await db.query(
    "insert into pp_consents(id,user_id,purpose,ref,version) values($1,$2,'production',$3,$4)",
    [id(), user.id, row.id, "print-v1/" + row.revision + "/" + digest(doc)],
  );
  await record(
    db,
    user.id,
    row,
    "signed",
    row.paid_at
      ? "Revised artwork confirmed. We’ll check your new proof."
      : "Proof signed. Your box is ready for practice checkout.",
  );
  return { id: row.id, payment: row.payment, version: row.revision };
}
async function payable(db: DB, orderId: string, at: Date) {
  const { row, doc, cfg } = await gate(db, orderId);
  const q = (
    await db.query(
      "select expires_at from pp_box_quotes q join pp_box_signatures s on s.quote_id=q.id where s.order_id=$1 and s.version=$2",
      [row.id, row.revision],
    )
  ).rows[0];
  if (
    row.stage !== "awaiting" ||
    row.paid_at ||
    row.data.hold ||
    !compatible(doc.proofs.config, cfg) ||
    row.total !== doc.amounts.total ||
    !(at.getTime() < q.expires_at.getTime())
  )
    return;
  return row;
}
export async function canPayBox(db: DB, orderId: string): Promise<boolean> {
  return !!(await payable(db, orderId, new Date()));
}
export async function confirmBoxPayment(db: DB, orderId: string, paidAt: Date): Promise<boolean> {
  const row = await payable(db, orderId, paidAt);
  if (!row) return false;
  row.paid_at = paidAt;
  row.stage = "review";
  row.data.due = new Date(paidAt.getTime() + 86400000 * 4).toISOString();
  await enqueue(db, row);
  await record(
    db,
    row.user_id,
    row,
    "paid",
    "Payment verified. We’ll review the print files before production.",
  );
  return true;
}

export async function commerce(op: string, p: any, user: User): Promise<any> {
  need(user?.id && process.env.PP_MODE === "local", "Practice orders require a signed-in account.", 403);
  const result = await tx(async (db) => {
    switch (op) {
      case "commerce.save":
        return save(db, user, p);
      case "commerce.proof":
        return proof(db, user, p);
      case "commerce.quote":
        return quote(db, user, p);
      case "commerce.sign":
        return sign(db, user, p);
      case "commerce.reopen": {
        await db.query("select id from pp_box_quotes where id=$1 and user_id=$2 for update", [
          p.quote,
          user.id,
        ]);
        const draft = await owned(db, user, p.id, Number(p.revision));
        const expired = await db.query(
          `update pp_box_quotes q set expires_at=least(expires_at,clock_timestamp())
       where draft=$1 and revision=$2 and id=$3 and not exists(select 1 from pp_box_signatures s where s.quote_id=q.id)`,
          [draft.id, draft.revision, p.quote],
        );
        need(expired.rowCount, "This box has already changed. Check My orders before editing.", 409);
        return (
          await db.query(
            "update pp_box_drafts set revision=revision+1,updated_at=clock_timestamp() where id=$1 returning id,revision,updated_at",
            [draft.id],
          )
        ).rows[0];
      }
      case "commerce.drafts":
        return (
          await db.query(
            "select id,revision,tier,pet_id,updated_at,body from pp_box_drafts where user_id=$1 order by updated_at desc",
            [user.id],
          )
        ).rows;
      case "commerce.open": {
        const d = await owned(db, user, p.id);
        const quote = (
          await db.query(
            "select q.*,s.order_id from pp_box_quotes q left join pp_box_signatures s on s.quote_id=q.id where draft=$1 and revision=$2",
            [d.id, d.revision],
          )
        ).rows[0];
        return { ...d, proofs: summary(d.proofs), quote: quote ? { ...quote, terms } : null };
      }
      default:
        return operations(db, user, op, p || {});
    }
  });
  // Persist wrong-item audit evidence while still rejecting the scan at the API.
  if (result instanceof RequestError) throw result;
  return result;
}
