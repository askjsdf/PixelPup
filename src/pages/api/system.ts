import { health } from "../../server/system/health";
import type { NextApiRequest, NextApiResponse } from "next";
import { need, tx, RequestError, hash, audit, id } from "../../server/system/db";
import {
  acceptLocal,
  cookieName,
  challenge,
  loginDelivery,
  verify,
  who,
  rate,
  logout,
  text,
} from "../../server/system/identity";
import { accessHelp } from "../../server/system/accessHelp";
import { catalog, updateCatalog } from "../../server/system/catalog";
import { account, photoUpload } from "../../server/system/accounts";
import { money } from "../../server/system/money";
import { creative, publicSkills } from "../../server/system/creative";
import { commerce } from "../../server/system/commerce";
import { ops, posts } from "../../server/system/ops";
import { staffAction, staffCookie, staffLogin, staffLogout, staffRoster, staffSession } from "../../server/system/staff";
import { projects } from "../../server/system/projects";
import { upload } from "../../server/system/upload";
export const config = { api: { bodyParser: { sizeLimit: "18mb" } } };
async function dispatch(req: NextApiRequest, res: NextApiResponse) {
  acceptLocal(req.headers.host, req.headers.origin, true);
  need(req.method === "POST", "Use POST.", 405);
  need(req.headers["content-type"]?.split(";")[0] === "application/json", "Use JSON.", 415);
  const op = text(req.body?.op, 55),
    d = req.body?.data ?? {};
  need(
    d && typeof d === "object" && !Array.isArray(d) && !JSON.stringify(d).includes("\\u0000"),
    "Invalid request.",
  );
  if (["commerce.act", "commerce.service"].includes(op) && typeof d.image === "string")
    need(Buffer.byteLength(JSON.stringify(d)) < 8 * 1024 * 1024, "File too large.", 413);
  else if (op !== "photo.add") need(Buffer.byteLength(JSON.stringify(d)) < 320000, "Request too large.", 413);
  const staff = req.body.scope === "staff";
  const cookie = staff ? staffCookie : cookieName;
  const token = req.cookies[cookie];
  const set = (s: string, seconds: number) =>
    res.setHeader(
      "Set-Cookie",
      cookie + "=" + s + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + seconds,
    );
  if (!staff && op === "public.contact") {
    await rate("login-help:" + hash(req.socket.remoteAddress || ""), 12, 3600);
    return tx(db => accessHelp(db, d));
  }
  if (op === "public.health") {
    const checks = await health();
    return { mode: "local", checks, check: process.env.PP_TEST === "1" ? process.env.PP_CHECK_ID : undefined };
  }
  if (op === "public.visit") {
    const area = text(d.area, 12);
    need(["home", "boxes", "gallery", "styles", "help", "story"].includes(area), "Unknown area.");
    await rate("visit:" + hash(req.socket.remoteAddress || ""), 100, 60);
    await tx((db) => db.query("insert into pp_events(id,kind,ref) values($1,'visit',$2)", [id(), area]));
    return {};
  }
  if (op === "public.skills") return tx(publicSkills);
  if (op === "public.posts") return tx(posts);
  if (op === "catalog") return tx((db) => catalog(db));
  if (staff && op === "staff.login") {
    await rate("staff-ip:" + hash(req.socket.remoteAddress || ""), 60, 600);
    const { session, user, freshUntil } = await staffLogin(d, token);
    set(session, 3600);
    return { user, freshUntil };
  }
  if (staff && op === "staff.logout") {
    await staffLogout(token);
    set("", 0);
    return {};
  }
  if (!staff && op === "auth.request") {
    await rate("request:" + hash(req.socket.remoteAddress || ""), 40, 3600);
    return challenge(d.email);
  }
  if (!staff && op === "auth.delivery") return loginDelivery(d.challenge);
  if (!staff && op === "auth.verify") {
    const { session, user } = await verify(d, token, text(req.body.expected,80,false));
    set(session, 86400);
    return { user };
  }
  if (!staff && op === "auth.logout") {
    await logout(token);
    set("", 0);
    return {};
  }
  const info = staff ? await staffSession(token, staffAction(op)) : null;
  const u = staff ? info?.user : await who(token);
  if (!u && op === "me") return { user: null, pets: [], assets: [], notifications: [] };
  need(u, "Sign in to continue.", 401);
  need(
    !req.body.expected || req.body.expected === u.id,
    "The active account changed. Refresh to protect your work.",
    409,
  );
  if (staff) {
    if (op === "me") return info;
    if (op === "staff.renew") {
      const {session, user, freshUntil} = await staffLogin(d, token, u);
      set(session, 3600);
      return {user, freshUntil};
    }
    if (op === "staff.list") return staffRoster(u);
    if (op === "staff.setEnabled") return staffRoster(u,d);
  }
  if (op.startsWith("project.")) return tx((db) => projects(db, op, d, u));
  if (op.startsWith("upload.")) return upload(op, d, u);
  if (op === "photo.add") {
    await rate("upload:" + u.id, 30, 300);
    return photoUpload(d, u);
  }
  if (op.startsWith("creative.")) return creative(op, d, u);
  if (op.startsWith("commerce.")) return commerce(op, d, u);
  if (op.startsWith("money.")) return money(op, d, u, staff ? token : undefined);
  if (op.startsWith("ops.")) return tx((db) => ops(db, op, d, u));
  if (op === "catalog.update") return tx((db) => updateCatalog(db, u, d));
  return tx((db) => account(db, op, d, u));
}
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "no-store");
  try {
    res.status(200).json({ ok: true, result: await dispatch(req, res) });
  } catch (e) {
    if (e instanceof RequestError && [401, 403, 404].includes(e.status) && process.env.PP_MODE === "local") {
      const op = String(req.body?.op || "");
      const staff = req.body?.scope === "staff";
      const token = req.cookies?.[staff ? staffCookie : cookieName];
      if (
        /^[a-zA-Z.]{1,50}$/.test(op) &&
        req.headers.origin === "http://" + req.headers.host &&
        token
      ) {
        await (staff ? staffSession(token).then(info=>info?.user) : who(token))
          .then((u) => tx((db) => audit(db, u?.id || null, "access.denied", op, { status: e.status })))
          .catch(() => {});
      }
    }
    if (e instanceof RequestError) return res.status(e.status).json({ ok: false, error: e.message });
    console.error("System request failed", (e as any)?.code, (e as any)?.name);
    res
      .status(500)
      .json({
        ok: false,
        error: "We couldn't finish this request. Check the latest status before retrying.",
      });
  }
}
