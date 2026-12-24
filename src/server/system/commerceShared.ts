import { audit, need, notify, id, type User, type DB } from "./db";
import { catalog } from "./catalog";
import { type Preset, type Stock, type Box } from "./commerceLayout";
import { units, digest, validText, type Signed } from "./commercePrint";
export type Address = {
  recipient: string;
  street: string;
  suite: string;
  city: string;
  state: string;
  zip: string;
  country: string;
};
export type Case = {
  id: string;
  kind: string;
  identity?: string;
  reason: string;
  piece?: string;
  status: string;
  opened: string;
  refund?: string;
  cost?: number;
  notes: string[];
  plan?: string;
  image?: string;
  address?: Address;
  issue?: string;
  resolution?: string;
  amount?: number;
  replyAt?: string;
};
export type Current = {
  run: string;
  assigned?: string[];
  stop: string[];
  reviewed: string[];
  accepted: Record<string, string>;
  received: string[];
  finished?: string[];
  dispatched?: string[];
  checked?: { image: string; weight: number; x: number; y: number; z: number; seal: string };
  checks?: Record<string, string>;
  oldTracking?: string[];
  quarantine?: { piece: string; tag: string; reason: string; at: string }[];
  tracking?: string;
  carrier?: string;
  labelledAt?: string;
  pickedUp?: string;
  delivered?: string;
  block?: string;
  busy?: boolean;
};
export type Row = {
  id: string;
  user_id: string;
  pet_id: string;
  payment: string;
  total: number;
  stage: string;
  paid_at?: Date;
  revision: number;
  data: {
    address: Address;
    addressVersion?: number;
    tracking: Current[];
    current: Current;
    cases: Case[];
    owner: string;
    hold?: string;
    due?: string;
    ticket?: string;
  };
  created_at: Date;
  updated_at: Date;
};
export function empty(assigned?: string[]): Current {
  return { run: id(), assigned, reviewed: [], stop: [], accepted: {}, received: [] };
}
export function address(a: any): Address {
  const out = { recipient: "", street: "", suite: "", city: "", state: "", zip: "", country: "US" };
  need(a && a.country === "US", "Select a US test address.");
  for (const k of ["recipient", "street", "city", "state", "zip", "suite"] as const) {
    out[k] = validText(a[k] ?? "", k === "recipient" ? 72 : k === "city" ? 64 : 120, k, k === "suite").trim();
  }
  need(
    Object.values(out).every((s) => !/[\r\n\t]/.test(s)),
    "Use one line for each address field.",
  );
  need(out.street.length >= 4 && /\p{L}/u.test(out.street), "Enter a street address.");
  need(/\p{L}/u.test(out.city) && /\p{L}/u.test(out.recipient), "Check the recipient and city.");
  out.state = out.state.toUpperCase();
  need(
    "AL AZ AR CA CO CT DE DC FL GA ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY"
      .split(" ")
      .includes(out.state),
    "This practice route only covers the contiguous US. You can keep your draft.",
  );
  need(/^\d{5}(-\d{4})?$/.test(out.zip) && !out.zip.startsWith("000"), "Enter a US ZIP code.");
  need(
    !/\bp[. ]*o[. ]*box\b|post[ .-]*office[ .-]*box\b|\b(apo|fpo|dpo)\b/i.test(
      out.street + " " + out.suite + " " + out.city,
    ),
    "For this practice route use a residential street address.",
  );
  return out;
}
export async function currentConfig(db: DB, tier: string): Promise<Preset> {
  const all = await catalog(db, true);
  const box = all.boxes.find((b: Box) => b.tier === tier);
  need(box, "Choose a box.");
  const skus = box.items.map((k: string) => all.skus.find((s: Stock) => s.key === k));
  need(
    skus.length && skus.every(Boolean),
    "Some items are unavailable. Save your work and choose another box.",
  );
  return { box, skus } as Preset;
}
export function compatible(a: Preset, b: Preset) {
  return (
    b.box.enabled &&
    b.skus.every((s) => s.enabled) &&
    a.box.tier === b.box.tier &&
    a.box.version === b.box.version &&
    a.skus.length === b.skus.length &&
    a.skus.every((s, i) => s.key === b.skus[i].key && s.version === b.skus[i].version)
  );
}
export function requireSupply(a: Preset, b: Preset) {
  need(compatible(a, b), "Box or print settings changed. Save a new draft or contact support.", 409);
}
export async function lockOrder(db: DB, key: string) {
  const row: Row = (await db.query("select * from pp_box_orders where id=$1 for update", [key])).rows[0];
  need(row, "Order not found.", 404);
  return row;
}
export async function signed(db: DB, row: Row) {
  const sign = (
    await db.query("select * from pp_box_signatures where order_id=$1 and version=$2", [row.id, row.revision])
  ).rows[0];
  need(sign && digest(sign.doc) === sign.digest, "Unable to verify the signed proof. Contact support.", 409);
  return sign.doc as Signed;
}
export async function gate(db: DB, key: string) {
  const res = (
    await db.query(
      `select doc->'design'->>'tier' as tier from pp_box_signatures where order_id=$1 order by version desc limit 1`,
      [key],
    )
  ).rows[0];
  need(res, "Order not found.", 404);
  const cfg = await currentConfig(db, res.tier);
  const row = await lockOrder(db, key);
  const doc = await signed(db, row);
  return { row, doc, cfg };
}
export async function record(
  db: DB,
  actor: string,
  row: Row,
  action: string,
  description?: string,
  details?: any,
) {
  await db.query(
    "update pp_box_orders set stage=$1,data=$2,revision=$3,paid_at=$4,updated_at=clock_timestamp() where id=$5",
    [row.stage, row.data, row.revision, row.paid_at ?? null, row.id],
  );
  await db.query(
    "insert into pp_box_events(order_id,actor,event,details,public_label) values($1,$2,$3,$4,$5)",
    [
      row.id,
      actor,
      action,
      { stage: row.stage, version: row.revision, run: row.data.current.run, ...details },
      description ?? null,
    ],
  );
  await audit(db, actor, "commerce." + action, row.id, { stage: row.stage, version: row.revision });
  if (description) await notify(db, row.user_id, "box", description, "/orders/?id=" + row.id);
}
export function admin(user: User) {
  need(user.role === "owner" || user.role === "operator", "This action requires an operations account.", 403);
}
export async function enqueue(db: DB, row: Row) {
  const current = row.data.current;
  await db.query(
    "insert into pp_box_jobs(id,order_id,version,run,assigned) values($1,$2,$3,$4,$5) on conflict do nothing",
    [id(), row.id, row.revision, current.run, current.assigned ?? null],
  );
}
export const pieces = (doc: Signed, row: Row) => units(doc.proofs.config.skus, row.data.current.assigned);
export const position = (row: Row, piece: string) =>
  [row.id, row.revision, row.data.current.run, piece].join("/");
export const activeCase = (r: Row) => r.data.cases.find((c) => !["closed", "declined"].includes(c.status));
