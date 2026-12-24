import sharp from "sharp";
import { checkPhotoType, inspectPhoto, photoAdvice, photoChunk, photoLimit } from "../../lib/validatePhoto";
import { audit, hash, id, need, putFile, RequestError, tx, type DB, type User } from "./db";
import { rate, text } from "./identity";

const consentVersion = "private-photo-v2";
const unavailable = "Upload not found or expired. Select the photo again.";
const invalid = "This photo is unreadable. Export a fresh JPG, PNG or still WebP.";
const incomplete = "Upload interrupted. Retry with the same photo to resume.";

function decode(encoded: string, maxBytes: number) {
  need(typeof encoded === "string" && encoded.length <= Math.ceil(maxBytes / 3) * 4, "File too large.", 413);
  const bytes = Buffer.from(encoded, "base64");
  need(bytes.length > 0 && bytes.length <= maxBytes && bytes.toString("base64") === encoded, invalid);
  return bytes;
}

function verifySource(check: () => void) {
  try { check(); }
  catch (err) { throw new RequestError(err instanceof Error ? err.message : invalid); }
}

async function normalize(raw: Buffer, mime: string) {
  verifySource(() => inspectPhoto(raw, mime));
  const image = sharp(raw, { limitInputPixels: 36_000_000, failOn: "warning", sequentialRead: true });
  const meta = await image.metadata().catch(() => null);
  need(meta && "image/" + meta.format === mime && (meta.pages ?? 1) === 1 && meta.width && meta.height, invalid);
  // Preserve source resolution, apply EXIF rotation and strip metadata including GPS.
  const normalized = await image.rotate().flatten({ background: "#fff" }).toColourspace("srgb")
    .jpeg({ quality: 96, chromaSubsampling: "4:4:4" }).toBuffer({ resolveWithObject: true }).catch(() => null);
  need(normalized, invalid);
  return normalized;
}

// Serialize per buyer across duplicate submits and different pets sharing a quota.
async function owner(db: DB, user: User) {
  const account = await db.query("select id from users where id=$1 and role='buyer' and not disabled for update", [user.id]);
  need(account.rowCount, "Sign in as the photo owner.", 403);
}

async function pet(db: DB, userId: string, petId: string) {
  const p = (await db.query("select name from pets where user_id=$1 and id=$2 and not archived for update", [
    userId, petId,
  ])).rows[0];
  need(p, "Choose one of your pets.", 404);
  return p.name as string;
}

async function save(db: DB, uid: string, petId: string, name: string, image: Awaited<ReturnType<typeof normalize>>, version: string) {
  const quota = (await db.query("select count(*) from assets where user_id=$1 and not deleted and kind='photo'", [uid])).rows[0];
  need(+quota.count < 60, "Your test library holds up to 60 photos.");
  const { width, height } = image.info, assetId = id();
  const fileId = await putFile(db, uid, image.data, "image/jpeg", name + "-photo.jpg");
  await db.query(
    "insert into assets(id,user_id,pet_id,file_id,kind,label,printable,details) values($1,$2,$3,$4,'photo',$5,true,$6)",
    [assetId, uid, petId, fileId, name + " · " + width + " × " + height, { width, height }],
  );
  await db.query(
    "insert into pp_consents(id,user_id,purpose,ref,version) values($1,$2,'private-storage',$3,$4)",
    [id(), uid, assetId, version],
  );
  await audit(db, uid, "asset.upload", assetId);
  return { id: assetId, previewId: fileId, width, height, warning: photoAdvice(width, height) };
}

// Keep old clients and historical rehearsal scripts working with the same strict decoder.
export async function photoUpload(data: any, user: User) {
  need(user.role === "buyer", "Sign in as the photo owner.", 403);
  need(data.consent === true && typeof data.image === "string", "Confirm the private upload first.");
  const petId = text(data.petId, 80), prefix = /^data:(image\/(?:png|jpeg|webp));base64,/.exec(data.image);
  need(prefix, invalid);
  const raw = decode(data.image.slice(prefix[0].length), photoLimit);
  return tx(async db => {
    await owner(db, user);
    const name = await pet(db, user.id, petId);
    return save(db, user.id, petId, name, await normalize(raw, prefix[1]), consentVersion);
  });
}

type Receipt = {
  id: string; pet_id: string; mime: string; digest: string; size: number; received: number;
  asset_id: string | null; consent_version: string;
};

async function completed(db: DB, user: User, r: Receipt) {
  const a = (await db.query(
    `select a.file_id, a.details from assets a join files f on f.id=a.file_id and f.user_id=a.user_id
     where a.id=$1 and a.user_id=$2 and a.pet_id=$3 and not a.deleted and not f.deleted and not f.private
       and (a.expires_at is null or a.expires_at > now())
       and exists(select 1 from pp_consents c where c.ref=a.id and c.user_id=a.user_id
         and c.purpose='private-storage' and c.revoked is null and (c.expiry is null or c.expiry>now()))`,
    [r.asset_id, user.id, r.pet_id],
  )).rows[0];
  need(a, "This upload is no longer available.", 410);
  const { width, height } = a.details;
  return { id: r.asset_id, previewId: a.file_id, width, height, warning: photoAdvice(width, height) };
}

function progress(r: Receipt) {
  return { uploadId: r.id, received: r.received };
}

async function start(db: DB, user: User, d: any) {
  need(d.consent === true, "Confirm the private upload first.");
  const petId = text(d.petId, 80), digest = text(d.digest, 64);
  need(/^[a-f0-9]{64}$/.test(digest), "Check the source photo.");
  verifySource(() => checkPhotoType(d.mime, d.size));
  await pet(db, user.id, petId);
  await db.query("delete from pp_uploads where user_id=$1 and expires_at<=now()", [user.id]);
  const prior = (await db.query<Receipt>(
    "select * from pp_uploads where user_id=$1 and pet_id=$2 and digest=$3 for update", [user.id, petId, digest],
  )).rows[0];
  if (prior) {
    need(prior.size === d.size && prior.mime === d.mime, "Select the original file to resume.", 409);
    return { ...progress(prior), result: prior.asset_id ? await completed(db, user, prior) : undefined };
  }
  const open = (await db.query(
    "select count(*) from pp_uploads where user_id=$1 and asset_id is null", [user.id],
  )).rows[0];
  need(+open.count < 6, "Finish an earlier upload first. Unfinished uploads expire in 24 hours.", 429);
  const uploadId = id();
  await db.query(
    "insert into pp_uploads(id,user_id,pet_id,digest,mime,size,consent_version) values($1,$2,$3,$4,$5,$6,$7)",
    [uploadId, user.id, petId, digest, d.mime, d.size, consentVersion],
  );
  return { uploadId, received: 0 };
}

async function append(db: DB, r: Receipt, data: any) {
  const offset = data.offset;
  need(Number.isSafeInteger(offset) && offset >= 0 && offset < r.size && offset <= r.received &&
    offset % photoChunk === 0, incomplete, 409);
  const part = decode(data.chunk, photoChunk);
  need(part.length === Math.min(photoChunk, r.size - offset), incomplete, 409);
  if (offset < r.received) {
    const prior = (await db.query(
      "select payload from pp_upload_chunks where upload_id=$1 and start_byte=$2", [r.id, offset],
    )).rows[0];
    need(prior?.payload.equals(part), "A different photo is already uploading.", 409);
    return progress(r);
  }
  await db.query("insert into pp_upload_chunks(upload_id,start_byte,payload) values($1,$2,$3)", [r.id, offset, part]);
  r.received += part.length;
  await db.query("update pp_uploads set received=$2 where id=$1", [r.id, r.received]);
  return progress(r);
}

async function finish(db: DB, user: User, r: Receipt, name: string) {
  need(r.received === r.size, incomplete, 409);
  const chunks = await db.query("select payload from pp_upload_chunks where upload_id=$1 order by start_byte", [r.id]);
  const raw = Buffer.concat(chunks.rows.map(row => row.payload));
  let normalized;
  try {
    need(raw.length === r.size && hash(raw) === r.digest, "Upload verification failed. Select the photo again.");
    normalized = await normalize(raw, r.mime);
  } catch (error) {
    if (!(error instanceof RequestError)) throw error;
    // Commit removal of rejected bytes. A storage outage instead rolls back and permits retry.
    await db.query("delete from pp_uploads where id=$1", [r.id]);
    return error;
  }
  const result = await save(db, user.id, r.pet_id, name, normalized, r.consent_version);
  await db.query("update pp_uploads set asset_id=$2,expires_at=now()+interval '24 hours' where id=$1", [r.id, result.id]);
  await db.query("delete from pp_upload_chunks where upload_id=$1", [r.id]);
  return result;
}

export async function upload(op: string, data: any, user: User) {
  need(user.role === "buyer", "Sign in as the photo owner.", 403);
  need(["upload.start", "upload.chunk", "upload.finish"].includes(op), "Unknown upload action.");
  await rate(op + ":" + user.id, op === "upload.chunk" ? 1900 : 60, 300);
  const out = await tx(async db => {
    await owner(db, user);
    if (op === "upload.start") return start(db, user, data);
    const uploadId = text(data.uploadId, 80);
    const r = (await db.query<Receipt>(
      "select * from pp_uploads where id=$1 and user_id=$2 and expires_at>now() for update", [uploadId, user.id],
    )).rows[0];
    need(r, unavailable, 404);
    const name = await pet(db, user.id, r.pet_id);
    if (r.asset_id) {
      const result = await completed(db, user, r);
      return op === "upload.finish" ? result : { ...progress(r), result };
    }
    return op === "upload.chunk" ? append(db, r, data) : finish(db, user, r, name);
  });
  if (out instanceof RequestError) throw out;
  return out;
}

export async function expireUploads() {
  // Cascade removes all staged chunks; completed receipts have no bytes and don't own the final asset.
  return tx(async db => (await db.query(
    `delete from pp_uploads where id in (
      select id from pp_uploads where expires_at <= now() order by expires_at limit 100 for update skip locked
    )`,
  )).rowCount);
}
