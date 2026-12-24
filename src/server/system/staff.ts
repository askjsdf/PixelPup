import { randomBytes } from "node:crypto";
import { tx, root, hash, need, id, audit, type DB, type User } from "./db";
import { text } from "./text";
import { localCookie, rate } from "./identity";
import { staffRole, roles, readFactor, verifyFactor } from "./staff-factor.mjs";

export const staffCookie = localCookie("pp_local_staff");
const denied = "Check your staff account, password and a new authenticator code.";
type Role = Exclude<User["role"], "buyer">;
const roleFor = (name: string): Role => (name === "factoryb" ? "factory" : name) as Role;
const allowed = new Set([
  "me",
  "staff.renew",
  "staff.list",
  "staff.setEnabled",
  "catalog.update",
  "ops.overview",
  "ops.respond",
  "ops.replyAccess",
  "ops.content",
  "ops.impact",
  "ops.post",
  "commerce.adminList",
  "commerce.adminOrder",
  "commerce.shipping",
  "commerce.act",
  "creative.admin",
  "creative.proof",
  "creative.decide",
  "creative.resolve",
  "creative.sample",
  "creative.draft",
  "creative.publish",
  "creative.rollback",
  "creative.pause",
  "creative.resume",
  "money.admin",
  "money.statement",
  "money.decide",
  "money.fault",
  "money.audit",
  "money.returnExtra",
  "money.dispute",
  "money.control",
  "money.adjust",
  "money.resolve",
]);
const ordinary = new Set([
  "me",
  "staff.renew",
  "staff.list",
  "ops.overview",
  "ops.content",
  "ops.impact",
  "commerce.adminList",
  "commerce.adminOrder",
  "creative.admin",
  "money.admin",
]);
export function staffAction(op: string) {
  // Fault-injection harness needs test receipts for its own isolated account.
  if (process.env.PP_TEST === "1" && ["money.buy", "money.pay", "money.get"].includes(op)) return true;
  need(allowed.has(op), "Use your shopper account for this action.", 403);
  return !ordinary.has(op);
}

export async function staffLogin(data: any, previous?: string, renewFor?: User) {
  const email = text(data.email, 128).toLowerCase();
  const name = staffRole(email);
  need(
    name &&
      typeof data.password === "string" &&
      data.password.length <= 128 &&
      typeof data.code === "string" &&
      /^[0-9]{6}$/.test(data.code),
    denied,
    403,
  );
  await rate("staff-login:" + hash(email), 10, 600);
  const factor = readFactor(root, name);
  const step = await verifyFactor(factor, data.password, data.code);
  need(factor && step !== null, denied, 403);
  const role = roleFor(name);
  return tx(async (db) => {
    const user = await ensureAccount(db, email, role);
    need(user && !user.disabled && (!renewFor || user.id === renewFor.id), denied, 403);
    if (renewFor) {
      const current = await db.query(
        "select 1 from pp_staff_sessions where token=$1 and user_id=$2 and expires_at>now() and credential_id=$3 for update",
        [hash(previous || ""), user.id, factor.id],
      );
      need(current.rowCount, "Session expired. Sign in again.", 401);
    }
    // Compare-and-set prevents two sign-ins in the same slot, even across processes.
    const used = await db.query(
      `insert into pp_staff_mfa(user_id,credential_id,last_step) values($1,$2,$3)
      on conflict (user_id) do update set last_step=excluded.last_step,credential_id=excluded.credential_id
      where pp_staff_mfa.credential_id<>excluded.credential_id or pp_staff_mfa.last_step<excluded.last_step
      returning user_id`,
      [user.id, factor.id, step],
    );
    need(used.rowCount, denied, 403);
    const session = randomBytes(32).toString("hex");
    if (previous) await db.query("delete from pp_staff_sessions where token=$1", [hash(previous)]);
    await db.query("delete from pp_staff_sessions where user_id=$1 and expires_at<=now()", [user.id]);
    const s = await db.query(
      `insert into pp_staff_sessions(token,user_id,credential_id,role,expires_at)
      values($1,$2,$3,$4,now()+interval '1 hour') returning verified_at+interval '10 min' as "freshUntil"`,
      [hash(session), user.id, factor.id, role],
    );
    await audit(db, user.id, renewFor ? "staff.renew" : "staff.login", user.id);
    return { session, user: { id: user.id, email, role }, freshUntil: s.rows[0].freshUntil };
  });
}

async function ensureAccount(db: DB, email: string, role: Role) {
  await db.query("insert into users(id,email,role) values($1,$2,$3) on conflict(email) do nothing", [
    id(),
    email,
    role,
  ]);
  // Never auto-promote a preexisting user or reverse an administrator's role change.
  return (
    await db.query("select id,disabled from users where email=$1 and role=$2 for update", [email, role])
  ).rows[0];
}
export async function staffLogout(token?: string) {
  if (!token) return;
  await tx(async (db) => {
    const removed = await db.query("delete from pp_staff_sessions where token=$1 returning user_id", [
      hash(token),
    ]);
    if (removed.rowCount) await audit(db, removed.rows[0].user_id, "staff.logout", removed.rows[0].user_id);
  });
}
export async function staffSession(token?: string, fresh = false) {
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const row = await tx(
    async (db) =>
      (
        await db.query(
          `
    select u.id,u.email,u.role,s.credential_id,s.verified_at+interval '10 min' as until,
      s.verified_at>now()-interval '10 min' as fresh
    from pp_staff_sessions s join users u on s.user_id=u.id and s.role=u.role
    where s.token=$1 and s.expires_at>now() and not u.disabled and u.role<>'buyer'`,
          [hash(token)],
        )
      ).rows[0],
  );
  if (!row) return null;
  const name = staffRole(row.email);
  if (!name || row.role !== roleFor(name) || row.credential_id !== readFactor(root, name)?.id) return null;
  need(!fresh || row.fresh, "请在后台顶部重新验证，再确认此次操作。", 428);
  return { user: { id: row.id, email: row.email, role: row.role } as User, freshUntil: row.until };
}
export async function staffRoster(user: User, data?: any) {
  need(user.role === "owner", "Owner access required.", 403);
  return tx(async (db) => {
    if (data) {
      const name = staffRole(data.email);
      need(name && name !== "owner" && typeof data.enabled === "boolean", "Choose another staff member.");
      const target = await ensureAccount(db, data.email, roleFor(name));
      need(target && target.id !== user.id, "Staff account mismatch.", 409);
      if (target.disabled === data.enabled) {
        await db.query("update users set disabled=$2 where id=$1", [target.id, !data.enabled]);
        await db.query("delete from pp_staff_sessions where user_id=$1", [target.id]);
        await db.query("delete from sessions where user_id=$1", [target.id]);
        await audit(db, user.id, data.enabled ? "staff.enable" : "staff.disable", target.id);
      }
    }
    const rows = (await db.query("select email,role,disabled from users where role<>'buyer'")).rows;
    return roles
      .filter((name) => name !== "owner")
      .map((name) => {
        const email = name + "@pixelpup.test",
          row = rows.find((u) => u.email === email);
        return { email, role: roleFor(name), enabled: !row?.disabled, enrolled: !!readFactor(root, name) };
      });
  });
}
