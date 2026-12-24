import { permittedAsset } from "./assetPermission";
import { localMail, loginChannel, validEmail, type MailChannel } from "./loginMail";
import { threads } from "./tickets";
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { tx, root, hash, need, id, audit, type DB, type User } from "./db";

// Cookies are scoped by host, not port. A preview must not replace the original shop's session.
export function localCookie(base: string, port = process.env.PP_PORT) {
  return port && /^\d{2,5}$/.test(port) && port !== "3020" ? base + "_" + port : base;
}
export const cookieName = localCookie("pp_local_session");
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
const reserved = /^(owner|operator|creator|factoryb?|warehouse)@pixelpup\.test$/;
function verifyKey(s: string) {
  const key = readFileSync(path.join(root, "runtime.key"));
  return createHmac("sha256", key).update(s).digest("hex");
}
export async function challenge(emailInput: string, channel: MailChannel = loginChannel()) {
  const email = text(emailInput, 200).toLowerCase();
  need(validEmail(email) && channel.accepts(email) && !reserved.test(email),
    channel.name === "local" ? "Use a fictional buyer address, e.g. milo@example.test." : "Check your email address.");
  await rate("mail:" + hash(email), 1, 60);
  const token = id(), code = randomInt(100000, 1000000).toString();
  await tx(async db => {
    need(!(await db.query("select 1 from users where email=$1 and role<>'buyer'", [email])).rowCount,
      "Use the staff sign-in page.", 403);
    await db.query("update challenges set closed=true where email=$1 and not closed", [email]);
    await db.query("insert into challenges(id,email,verifier,expires) values ($1,$2,$3,now()+interval '10 min')",
      [token, email, verifyKey(token + code)]);
    await db.query("insert into pp_login_delivery(challenge_id,channel,state) values ($1,$2,'sending')",
      [token, channel.name]);
  });
  // No provider I/O inside a database transaction. A missing acknowledgement never triggers a second send.
  const receipt = await channel.send(email, code, token);
  await tx(async db => {
    await db.query("update pp_login_delivery set state=$2,remote_id=$3,attempts=$4,checked_at=now() where challenge_id=$1",
      [token,receipt.state,receipt.remoteId ?? null,receipt.attempts]);
    if (receipt.state === "failed") await db.query("update challenges set closed=true where id=$1", [token]);
  });
  const local = channel === localMail && process.env.PP_MODE === "local";
  return { challenge: token, ...(local ? { inbox: code } : {}), state: receipt.state,
    masked: email.slice(0, 1) + "•••@" + email.split("@")[1] };
}

export async function loginDelivery(input: string, channel: MailChannel = loginChannel()) {
  const key = text(input, 80);
  const row = await tx(async db => {
    const entry = (await db.query(
      `select d.state,d.remote_id,c.closed,c.expires<=now() expired,d.checked_at < now()-interval '5 sec' due
       from pp_login_delivery d join challenges c on c.id=d.challenge_id
       where c.id=$1 and d.channel=$2 for update of d`, [key,channel.name])).rows[0];
    if (!entry || entry.expired || entry.closed && entry.state !== "failed") return {state:"expired"};
    if (!entry.due || !entry.remote_id || ["delivered","failed"].includes(entry.state)) return {state:entry.state};
    await db.query("update pp_login_delivery set checked_at=now() where challenge_id=$1", [key]);
    return {state:entry.state,remote:entry.remote_id};
  });
  if (!row.remote) return {state:row.state};
  const state = await channel.status(row.remote);
  return tx(async db => {
    await db.query("update pp_login_delivery set state=$2 where challenge_id=$1 and state not in ('delivered','failed')",
      [key, state]);
    if (state === "failed") await db.query("update challenges set closed=true where id=$1", [key]);
    return {state};
  });
}

export async function verify(data: any, previous?: string, resumeId?: string) {
  const challengeId = text(data.challenge, 80), code = text(data.code, 10);
  const result = await tx(async (db) => {
    const c = (await db.query(
      `select c.* from challenges c join pp_login_delivery d on c.id=d.challenge_id
       where c.id=$1 and not c.closed and c.expires>now() and c.failures<5 and d.channel=$2
       and d.state not in ('failed','sending') for update of c`,
      [challengeId, loginChannel().name])).rows[0];
    if (!c || reserved.test(c.email)) return null;
    const expected = Buffer.from(c.verifier), supplied = Buffer.from(verifyKey(challengeId + code));
    if (!/^\d{6}$/.test(code) || expected.length !== supplied.length || !timingSafeEqual(expected,supplied)) {
      await db.query("update challenges set failures=failures+1,closed=(failures>=4) where id=$1", [challengeId]);
      return null;
    }
    await db.query("update challenges set closed=true where id=$1", [challengeId]);
    if (resumeId) {
      const same = await db.query("select 1 from users where id=$1 and email=$2 and role='buyer' and not disabled for share", [resumeId,c.email]);
      if (!same.rowCount) return null;
    }
    const user = (await db.query<User>(
      `insert into users(id,email,role) values ($1,$2,'buyer') on conflict(email)
       do update set email=excluded.email where users.role='buyer' and not users.disabled returning id,email,role`,
      [id(), c.email])).rows[0];
    if (!user) return null;
    const session = randomBytes(32).toString("hex");
    if (previous) await db.query("delete from sessions where token=$1", [hash(previous)]);
    await db.query("insert into sessions(token,user_id,expires) values ($1,$2,now()+interval '1 day')",
      [hash(session),user.id]);
    await audit(db, user.id, "account.login", user.id);
    return { session, user };
  });
  need(result, "This code is incorrect or has expired. Use the newest code or request another.", 400);
  return result;
}
export async function who(token?: string) {
  if (!token || token.length !== 64) return null;
  return tx(async db => (await db.query<User>(
    "select u.id,u.email,u.role from sessions s join users u on u.id=s.user_id where s.token=$1 and s.expires>now() and not u.disabled and u.role='buyer'",
    [hash(token)])).rows[0] || null);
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
   from assets a where a.user_id=$1 and ${permittedAsset} order by a.created_at desc`),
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
