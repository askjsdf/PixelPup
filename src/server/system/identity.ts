import { threads } from "./tickets";
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { tx, root, hash, need, id, audit, type DB, type User } from "./db";

export const cookieName = "pp_local_session";
export function acceptLocal(host: string | undefined, origin?: string, write = false) {
  const valid = !!host && /^(127\.0\.0\.1|localhost)(:[0-9]{1,5})?$/.test(host);
  need(
    process.env.PP_MODE === "local" && process.env.PP_DATABASE_URL && valid,
    "Rehearsal is available on this computer only.",
    403,
  );
  if (origin || write) need(origin === "http://" + host, "Invalid request origin.", 403);
}
import { text } from "./text";
export { text };
export async function rate(key: string, limit: number, windowSeconds: number) {
  const result = await tx(
    async (db) =>
      (
        await db.query(
          `insert into pp_limits(key,hits,expires) values($1,1,now()+$2*interval '1 second')
 on conflict(key) do update set hits=case when pp_limits.expires<=now() then 1 else pp_limits.hits+1 end,
 expires=case when pp_limits.expires<=now() then excluded.expires else pp_limits.expires end returning hits`,
          [key, windowSeconds],
        )
      ).rows[0],
  );
  need(result.hits <= limit, "Please wait before trying again.", 429);
}
const roleFor = (email: string): User["role"] => {
  if (email === "factoryb@pixelpup.test") return "factory";
  const match = /^(owner|operator|creator|factory|warehouse)@pixelpup\.test$/.exec(email);
  return match ? (match[1] as User["role"]) : "buyer";
};
function verifyKey(s: string) {
  const key = readFileSync(path.join(root, "runtime.key"));
  return createHmac("sha256", key).update(s).digest("hex");
}
export async function challenge(emailInput: string) {
  const email = text(emailInput, 200).toLowerCase();
  need(
    /^[a-z0-9][a-z0-9_.+-]{0,62}@[a-z0-9][a-z0-9.-]{0,99}\.test$/.test(email),
    "Use a fictional .test address, e.g. milo@example.test.",
  );
  await rate("mail:" + hash(email), 1, 60);
  return tx(async (db) => {
    const token = id(),
      code = randomInt(100000, 1000000).toString();
    await db.query("update challenges set closed=true where email=$1 and not closed", [email]);
    await db.query(
      "insert into challenges(id,email,verifier,expires) values ($1,$2,$3,now()+interval '10 min')",
      [token, email, verifyKey(token + code)],
    );
    // The isolated test mailbox is shown only to this request. No real messaging or shopper data.
    return { challenge: token, inbox: code, staff: roleFor(email) !== "buyer" };
  });
}
export async function verify(data: any, previous?: string) {
  const challengeId = text(data.challenge, 80),
    code = text(data.code, 10);
  const result = await tx(async (db) => {
    const {
      rows: [c],
    } = await db.query(
      "select * from challenges where id=$1 and not closed and expires>now() and failures<5 for update",
      [challengeId],
    );
    if (!c) return null;
    const role = roleFor(c.email);
    const ok =
      role === "buyer" ||
      timingSafeEqual(
        Buffer.from(hash(String(data.key || ""))),
        Buffer.from(hash(readFileSync(path.join(root, "staff.key"), "utf8").trim())),
      );
    if (!ok || c.verifier !== verifyKey(challengeId + code)) {
      await db.query("update challenges set failures=failures+1 where id=$1", [challengeId]);
      return null;
    }
    await db.query("update challenges set closed=true where id=$1", [challengeId]);
    const {
      rows: [user],
    } = await db.query<User>(
      "insert into users(id,email,role) values ($1,$2,$3) on conflict(email) do update set email=excluded.email returning id,email,role",
      [id(), c.email, role],
    );
    if ((await db.query("select disabled from users where id=$1", [user.id])).rows[0].disabled) return null;
    const session = randomBytes(32).toString("hex");
    if (previous) await db.query("delete from sessions where token=$1", [hash(previous)]);
    await db.query(
      "insert into sessions(token,user_id,expires) values ($1,$2,now()+$3*interval '1 minute')",
      [hash(session), user.id, role === "buyer" ? 1440 : 60],
    );
    await audit(db, user.id, "account.login", user.id);
    return { session, user };
  });
  need(result, "Invalid or expired code. Staff also need the local access key.", 400);
  return result;
}
export async function who(token?: string) {
  if (!token || token.length !== 64) return null;
  return tx(
    async (db) =>
      (
        await db.query<User>(
          "select u.id,u.email,u.role from sessions s join users u on u.id=s.user_id where s.token=$1 and s.expires>now() and not u.disabled",
          [hash(token)],
        )
      ).rows[0] || null,
  );
}
export async function logout(token?: string) {
  if (token) await tx((db) => db.query("delete from sessions where token=$1", [hash(token)]));
}
export async function sessionView(db: DB, user: User) {
  const own = [user.id];
  const rows = async (sql: string) => (await db.query(sql, own)).rows;
  return {
    user,
    pets: await rows(
      "select id,name,details,archived,revision,updated_at from pets where user_id=$1 order by archived,updated_at desc",
    ),
    assets:
      await rows(`select id,pet_id,kind,label,printable,expires_at,case when kind='photo' then file_id else details->>'previewId' end as "previewId",created_at
   from assets where user_id=$1 and not deleted and (expires_at is null or expires_at>now()) order by created_at desc`),
    work: await rows(
      "select id,kind,pet_id,rev,updated_at from creative_projects where user_id=$1 order by updated_at desc",
    ),
    attention: await rows(
      "select id,kind,status,error,expires_at from creative_jobs where user_id=$1 and (status in ('review','unknown','failed') or (expires_at>now() and expires_at<now()+interval '7 days')) order by created_at desc limit 8",
    ),
    unpaid: await rows(
      "select id,kind,status,expires_at from money_payments where user_id=$1 and (status in ('review','pending') or (status='open' and expires_at>now())) order by created_at desc limit 8",
    ),
    notifications: await rows(
      "select id,kind,message,link,created_at,seen from pp_notifications where user_id=$1 order by created_at desc limit 50",
    ),
    threads: await threads(db, user.id),
    tickets: await rows(
      "select id,category,ref,body,status,reply,occurrences,created_at from pp_tickets where user_id=$1 order by created_at desc limit 30",
    ),
    consents: await rows(
      "select id,purpose,ref,expiry,created_at,revoked from pp_consents where user_id=$1 order by created_at desc limit 100",
    ),
  };
}
