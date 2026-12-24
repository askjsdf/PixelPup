import type { NextApiRequest, NextApiResponse } from "next";
import { need, RequestError, tx } from "../../server/system/db";
import { acceptLocal, cookieName, who, text } from "../../server/system/identity";
import { personalFile } from "../../server/system/accounts";
import { staffCookie, staffSession } from "../../server/system/staff";
import { commerceFile } from "../../server/system/commerce";
import { publicPreview } from "../../server/system/ops";
export const config = { api: { responseLimit: false } };
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  try {
    acceptLocal(req.headers.host, req.headers.origin);
    need(req.method === "GET", "Use GET.", 405);
    if (req.query.post) {
      const bytes = await tx((db) => publicPreview(db, text(req.query.post)));
      return res.status(200).setHeader("Content-Type", "image/webp").send(bytes);
    }
    const adminFile = req.query.production || req.query.grant;
    const token = req.cookies[staffCookie];
    const u = adminFile ? (await staffSession(token, true))?.user : await who(req.cookies[cookieName]);
    need(u, "Please sign in.", 401);
    if (req.query.grant) {
      const bytes = await tx((db) => publicPreview(db, text(req.query.grant), u));
      return res.status(200).setHeader("Content-Type", "image/webp").send(bytes);
    }
    const f = req.query.production
      ? await commerceFile(u, text(req.query.production, 256))
      : await personalFile(u, text(req.query.id), req.query.download === "1");
    // During a long export, a manager may suspend the operator. Recheck before release.
    if (adminFile) need((await staffSession(token, true))?.user.id === u.id, "Session ended.", 401);
    const dl = req.query.download || req.query.production || !/^image\/(png|jpeg|webp)$/.test(f.mime);
    const safe = encodeURIComponent(f.name.replace(/[^\p{L}\p{N} ._-]/gu, "-"));
    res.setHeader("Content-Disposition", (dl ? "attachment" : "inline") + "; filename*=UTF-8''" + safe);
    res.setHeader("Content-Type", f.mime);
    res.status(200).send(f.bytes);
  } catch (e) {
    res.status(e instanceof RequestError ? e.status : 500).end("Unavailable");
  }
}
