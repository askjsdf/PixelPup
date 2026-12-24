import { prepare, retryObjects, removePrivate } from "./objects";
import { Pool, type PoolClient } from "pg";
import { randomUUID, createHash } from "node:crypto";
import path from "node:path";
import fs from "node:fs/promises";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";

export type DB = PoolClient;
export type User = {
  id: string;
  email: string;
  role: "buyer" | "owner" | "creator" | "operator" | "factory" | "warehouse";
};
export class RequestError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
    this.name = "RequestError";
  }
}
export function need(condition: unknown, message: string, status = 400): asserts condition {
  if (!condition) throw new RequestError(message, status);
}
export const id = () => randomUUID();
export const root = path.resolve(process.env.PP_DATA_DIR || ".local-system");
const systemGlobal = globalThis as typeof globalThis & { pixelPool?: Pool };
export const pool = (systemGlobal.pixelPool ??= new Pool({
  connectionString: process.env.PP_DATABASE_URL || "postgresql://disabled@127.0.0.1:1/disabled",
  max: 6,
  idleTimeoutMillis: 12000,
  connectionTimeoutMillis: 6000,
  allowExitOnIdle: true,
}));
if (!pool.listenerCount("error")) pool.on("error", () => console.error("PixelPup DB connection interrupted"));
// Object storage is not part of PostgreSQL's transaction. Only unlink files that
// this transaction created exclusively. Never guess the outcome of a lost COMMIT.
type Staged = { undo: (() => Promise<void>)[]; writes: Promise<void>[]; files: Set<string>; closed: boolean };
const staged = new WeakMap<DB, Staged>();
export async function tx<T>(work: (db: DB) => Promise<T>): Promise<T> {
  need(
    process.env.PP_MODE === "local" && process.env.PP_DATABASE_URL,
    "Private rehearsal server is off.",
    503,
  );
  const db = await pool.connect();
  let discard = false,
    commitSent = false;
  const local: Staged = { undo: [], writes: [], files: new Set(), closed: false };
  staged.set(db, local);
  try {
    await db.query("BEGIN");
    const result = await work(db);
    local.closed = true;
    await Promise.all(local.writes);
    commitSent = true;
    const committed = await db.query("COMMIT");
    if (committed.command === "ROLLBACK") {
      commitSent = false;
      throw new RequestError("Transaction rolled back.", 409);
    }
    return result;
  } catch (e) {
    local.closed = true;
    try {
      await db.query("ROLLBACK");
    } catch {
      discard = true;
    }
    if (!commitSent) {
      await Promise.allSettled(local.writes);
      for (const rollback of local.undo) {
        try { await rollback(); } catch { console.error("PP_TASK_ERROR storage"); }
      }
      for (const file of local.files) {
        try {
          await fs.unlink(file);
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== "ENOENT")
            console.error("PP_TASK_ERROR storage");
        }
      }
    }
    throw e;
  } finally {
    staged.delete(db);
    db.release(discard);
  }
}
export async function notify(db: DB, userId: string, kind: string, message: string, link = "") {
  const key = id();
  await db.query("insert into pp_notifications(id,user_id,kind,message,link) values ($1,$2,$3,$4,$5)", [
    key,
    userId,
    kind,
    message,
    link,
  ]);
  await db.query("insert into pp_queue(id,kind,body) values ($1,'mail',$2)", [
    key,
    JSON.stringify({ userId, kind, message, link }),
  ]);
}
export async function audit(
  db: DB,
  userId: string | null,
  action: string,
  ref: string,
  details: unknown = {},
) {
  await db.query("insert into pp_audit(user_id,action,ref,details) values ($1,$2,$3,$4)", [
    userId,
    action,
    ref,
    JSON.stringify(details),
  ]);
}
export const hash = (input: Buffer | string) => createHash("sha256").update(input).digest("hex");
let backend: S3Client | undefined;
function bucket() {
  const env = process.env;
  if (!env.PP_S3_BUCKET) return null;
  need(
    env.PP_S3_BUCKET.endsWith("-sandbox") &&
      env.PP_S3_ENDPOINT?.startsWith("https://") &&
      env.PP_S3_KEY &&
      env.PP_S3_SECRET,
    "Unverified object storage.",
    503,
  );
  const client = (backend ??= new S3Client({
    endpoint: env.PP_S3_ENDPOINT,
    region: env.PP_S3_REGION || "us-east-1",
    forcePathStyle: true,
    maxAttempts: 1,
    credentials: { accessKeyId: env.PP_S3_KEY, secretAccessKey: env.PP_S3_SECRET },
  }));
  return { client, Bucket: env.PP_S3_BUCKET };
}
export async function putFile(db: DB, userId: string, bytes: Buffer, mime: string, name: string) {
  const key = id(),
    digest = hash(bytes),
    store = bucket();
  need(bytes.length && bytes.length <= 180 * 1024 * 1024, "Unsupported file size.");
  const local = staged.get(db);
  need(local && !local.closed, "File storage requires an active transaction.", 409);
  if (store) {
    const { upload, rollback } = prepare(store,root,key,bytes,mime);
    local.undo.push(rollback);
    local.writes.push(upload);
    await upload;
    need(!local.closed, "File transaction ended early.", 409);
  } else {
    const folder = path.join(root, "objects", key.slice(0, 2));
    const target = path.join(folder, key);
    const write = (async () => {
      await fs.mkdir(folder, { recursive: true, mode: 0o700 });
      const handle = await fs.open(target, "wx", 0o600);
      local.files.add(target);
      try {
        await handle.writeFile(bytes);
        await handle.sync();
      } finally {
        await handle.close();
      }
    })();
    local.writes.push(write);
    await write;
    need(!local.closed, "File transaction ended early.", 409);
  }
  await db.query("insert into files (id,user_id,name,mime,size,digest) values ($1,$2,$3,$4,$5,$6)", [
    key,
    userId,
    name,
    mime,
    bytes.length,
    digest,
  ]);
  return key;
}
export async function setPrivate(db: DB, fileId: string, makePrivate = true) {
  await db.query("update files set private=$2 where id=$1", [fileId, makePrivate]);
}
export async function readFile(db: DB, userId: string, fileId: string): Promise<Buffer> {
  const {
    rows: [file],
  } = await db.query("select digest from files where id=$1 and user_id=$2 and not deleted", [fileId, userId]);
  need(file && /^[a-f0-9-]{36}$/.test(fileId), "File not available.", 404);
  const store = bucket();
  let bytes: Buffer;
  if (store) {
    const { Body } = await store.client.send(new GetObjectCommand({ Bucket: store.Bucket, Key: fileId }));
    need(Body, "File not available.", 404);
    bytes = Buffer.from(await Body.transformToByteArray());
  } else bytes = await fs.readFile(path.join(root, "objects", fileId.slice(0, 2), fileId));
  need(hash(bytes) === file.digest, "The file needs review.", 409);
  return bytes;
}

export const erasePrivate = (key:string) => removePrivate(bucket(),root,key);
export const storageTick = () => retryObjects(bucket(),root);
