import { type DB, type User, need, audit, notify, id } from "./db";
import { text } from "./text";
export async function requestHelp(db: DB, op: string, d: any, u: User) {
  const category = d.category === "account-closure" ? "account-closure" : "support";
  const body = text(d.body, 900),
    ref = text(d.ref, 90, false);
  await db.query("select id from users where id=$1 for update", [u.id]);
  if (op === "support.reply") {
    const key = text(d.id);
    const {
      rows: [r],
    } = await db.query(
      "update pp_tickets set status='open',updated_at=now(),followup=null where id=$1 and user_id=$2 and status!='closed' and category!='removal' returning id",
      [key, u.id],
    );
    need(r, "Please start a new request.", 404);
    await db.query("insert into pp_messages(ticket_id,author,body) values($1,'buyer',$2)", [key, body]);
    await audit(db, u.id, "support.reply", key);
    return { id: key };
  }
  if (category === "account-closure")
    need(u.role === "buyer", "Staff access requires a separate review.", 403);
  const {
    rows: [existing],
  } = await db.query(
    `update pp_tickets set occurrences=occurrences+1,updated_at=now()
  where id=(select id from pp_tickets where user_id=$1 and category=$2 and status!='closed' and (category='account-closure' or (ref=$3 and body=$4)) order by created_at limit 1) returning id`,
    [u.id, category, ref, body],
  );
  if (existing) return { id: existing.id };
  const key = id();
  await db.query("insert into pp_tickets(id,user_id,category,ref,body) values($1,$2,$3,$4,$5)", [
    key,
    u.id,
    category,
    ref,
    body,
  ]);
  await notify(
    db,
    u.id,
    "support",
    "We received your request. Follow the case on your account page.",
    "/account/#support",
  );
  await audit(db, u.id, "support.open", key, { category });
  return { id: key };
}
export async function threads(db: DB, userId?: string) {
  const result = await db.query(
    `select m.ticket_id,m.author,m.body,m.created_at from pp_messages m join pp_tickets t on t.id=m.ticket_id
  where ($1::text is null or t.user_id=$1) order by m.id desc limit 500`,
    [userId ?? null],
  );
  const grouped: Record<string, any[]> = {};
  for (const m of result.rows.reverse()) (grouped[m.ticket_id] ??= []).push(m);
  return grouped;
}
