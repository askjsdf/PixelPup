import { requestHelp } from "./tickets";
import { impact, requestRemoval } from "./privacy";
import sharp from "sharp";
import { tx, need, id, audit, notify, putFile, readFile, type DB, type User } from "./db";
import { text, sessionView } from "./identity";

export async function photoUpload(data: any, user: User) {
  need(data.consent === true && typeof data.image === "string", "Confirm the private upload first.");
  const petId = text(data.petId, 80),
    payload = data.image.match(/^data:image\/(png|jpeg|webp);base64,([a-zA-Z0-9+/=]+)$/);
  need(payload, "Choose a JPEG, PNG or still WebP image.");
  const raw = Buffer.from(payload[2], "base64");
  need(raw.length <= 12 * 1024 * 1024, "Choose a photo under 12 MiB.");
  const image = sharp(raw, { limitInputPixels: 36000000, failOn: "error", sequentialRead: true });
  const meta = await image.metadata().catch(() => null);
  need(
    meta && meta.format === payload[1] && (meta.pages ?? 1) === 1 && meta.width && meta.height,
    "Use a single, readable photo.",
  );
  const normalized = await image
    .rotate()
    .toColourspace("srgb")
    .jpeg({ quality: 96, chromaSubsampling: "4:4:4" })
    .toBuffer({ resolveWithObject: true })
    .catch(() => null);
  need(normalized, "This photo couldn't be opened.");
  const { width, height } = normalized.info,
    assetId = id();
  return tx(async (db) => {
    const {
      rows: [p],
    } = await db.query("select * from pets where user_id=$1 and id=$2 and not archived for update", [
      user.id,
      petId,
    ]);
    need(p, "Choose one of your pets.", 404);
    const quota = (
      await db.query("select count(*) from assets where user_id=$1 and not deleted and kind='photo'", [
        user.id,
      ])
    ).rows[0];
    need(+quota.count < 60, "Your test library holds up to 60 photos.");
    const fileId = await putFile(db, user.id, normalized.data, "image/jpeg", p.name + "-photo.jpg");
    await db.query(
      "insert into assets(id,user_id,pet_id,file_id,kind,label,printable,details) values($1,$2,$3,$4,'photo',$5,true,$6)",
      [assetId, user.id, petId, fileId, p.name + " · " + width + " × " + height, { width, height }],
    );
    await db.query(
      "insert into pp_consents(id,user_id,purpose,ref,version) values($1,$2,'private-storage',$3,'local-v1')",
      [id(), user.id, assetId],
    );
    await audit(db, user.id, "asset.upload", assetId);
    return { id: assetId, previewId: fileId, width, height };
  });
}
export async function personalFile(u: User, f: string, download = false) {
  return tx(async (db) => {
    const {
      rows: [file],
    } = await db.query(
      `select name,mime from files f where f.user_id=$1 and f.id=$2 and not f.private and not f.deleted
  and not exists(select 1 from assets where file_id=f.id and (kind='art' or deleted or expires_at<=now()))
  and not exists(select 1 from creative_files where file_id=f.id and expires_at<=now())`,
      [u.id, f],
    );
    need(file, "File unavailable.", 404);
    const bytes = await readFile(db, u.id, f);
    await audit(db, u.id, download ? "file.download" : "file.read", f);
    return { name: file.name as string, mime: file.mime as string, bytes };
  });
}
export async function account(db: DB, op: string, d: any, u: User) {
  const userId = u.id;
  if (op === "me") return sessionView(db, u);
  if (op === "pet.save") {
    const name = text(d.name, 16),
      details = {
        breed: text(d.details?.breed, 60, false),
        traits: text(d.details?.traits, 200, false),
        story: text(d.details?.story, 120, false),
        date: text(d.details?.date, 10, false),
      };
    const key = d.id ? text(d.id, 80) : id();
    const result = d.id
      ? await db.query(
          "update pets set name=$1,details=$2,revision=revision+1,updated_at=now() where id=$3 and user_id=$4 and revision=$5 returning revision",
          [name, details, key, userId, d.revision],
        )
      : await db.query("insert into pets(name,details,id,user_id) values($1,$2,$3,$4) returning revision", [
          name,
          details,
          key,
          userId,
        ]);
    need(result.rowCount, "Profile changed. Refresh and compare before saving.", 409);
    await audit(db, userId, "pet.save", key);
    return { id: key, revision: result.rows[0].revision };
  }
  if (op === "pet.archive") {
    const result = await db.query(
      "update pets set archived=$1,revision=revision+1,updated_at=now() where id=$2 and user_id=$3 returning id",
      [d.archived === true, text(d.id), userId],
    );
    need(result.rowCount, "Pet not found", 404);
    return { id: d.id };
  }
  if (op === "asset.impact") return impact(db, u, text(d.id));
  if (op === "asset.delete") {
    need(d.confirm === true, "Confirm removal first.");
    return requestRemoval(db, u, text(d.id));
  }
  if (op === "account.grant") {
    const ref = text(d.id);
    need(d.confirm === true, "Confirm optional gallery sharing.");
    const asset = (
      await db.query(
        "select * from assets where user_id=$1 and id=$2 and not deleted and kind='art' and (expires_at is null or expires_at>now())",
        [userId, ref],
      )
    ).rows[0];
    need(asset, "Select an available portrait.", 404);
    if (asset.details?.source) {
      const source = await db.query(
        "select id from assets where id=$1 and not deleted and user_id=$2 for share",
        [asset.details.source, userId],
      );
      need(source.rowCount, "The original photo is no longer available.");
    }
    await db.query("select id from assets where id=$1 for update", [ref]);
    const existing = (
      await db.query(
        "select id from pp_consents where user_id=$1 and ref=$2 and purpose='gallery' and revoked is null and expiry>now()",
        [userId, ref],
      )
    ).rows[0];
    if (existing) return { id: existing.id };
    const key = id();
    await db.query(
      "insert into pp_consents(id,user_id,purpose,ref,version,expiry) values($1,$2,'gallery',$3,'gallery-v1',now()+interval '30 days')",
      [key, userId, ref],
    );
    await audit(db, userId, "gallery.grant", key);
    return { id: key };
  }
  if (op === "account.revoke") {
    const res = await db.query(
      "update pp_consents set revoked=now() where id=$1 and user_id=$2 and purpose='gallery' and revoked is null returning id",
      [text(d.id), userId],
    );
    need(res.rowCount, "Permission not found.", 404);
    await db.query("update pp_posts set state='offline' where published->>'grant'=$1", [d.id]);
    await audit(db, userId, "gallery.revoke", d.id);
    return { revoked: true };
  }
  if (op === "support.open" || op === "support.reply") return requestHelp(db, op, d, u);
  if (op === "read.all") {
    await db.query("update pp_notifications set seen=true where user_id=$1", [userId]);
    return { ok: true };
  }
  need(false, "Unknown action.", 404);
}
