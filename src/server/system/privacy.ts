import path from "node:path";
import { unlink } from "node:fs/promises";
import { tx, type DB, type User, need, root, audit, notify, id } from "./db";

export async function impact(db: DB, user: User, key: string) {
  const ref = [user.id, key];
  const {
    rows: [a],
  } = await db.query(
    "select id from assets where user_id=$1 and id=$2 and kind='photo' and not deleted",
    ref,
  );
  need(a, "Photo unavailable.", 404);
  const rows = async (sql: string) => (await db.query(sql, ref)).rows;
  const projects = await rows(
    "select id,kind from creative_projects where user_id=$1 and (data->>'sourceId'=$2 or data->>'referenceId'=$2)",
  );
  const boxes = await rows("select id,tier from pp_box_drafts where user_id=$1 and strpos(body::text,$2)>0");
  const designs = await rows(
    "select id,status,expires_at,unlocked_at from creative_jobs where user_id=$1 and (source_id=$2 or reference_id=$2)",
  );
  const orders = await rows(
    "select distinct order_id from pp_box_signatures where signer=$1 and doc->'files' ? $2",
  );
  const grants = await rows(
    "select id,expiry from pp_consents where purpose='gallery' and user_id=$1 and revoked is null and expiry>now() and ref in (select id from assets where user_id=$1 and details->>'source'=$2)",
  );
  return { projects, boxes, designs, orders, grants };
}
export async function requestRemoval(db: DB, user: User, key: string) {
  const {
    rows: [asset],
  } = await db.query(
    "select id,file_id from assets where user_id=$1 and id=$2 and kind='photo' and not deleted for update",
    [user.id, key],
  );
  need(asset, "Photo unavailable.", 404);
  const linked = await impact(db, user, key);
  await db.query("update assets set deleted=true where id=$1", [key]);
  await db.query("update files set private=true where id=$1", [asset.file_id]);
  await db.query(
    "update pp_consents set revoked=now() where user_id=$1 and revoked is null and (ref=$2 or (purpose='gallery' and ref in (select id from assets where user_id=$1 and details->>'source'=$2)))",
    [user.id, key],
  );
  await db.query(
    "update pp_posts set state='offline' where published->>'grant' in (select id from pp_consents where user_id=$1 and revoked is not null)",
    [user.id],
  );
  const ticket = id();
  await db.query(
    "insert into pp_tickets(id,user_id,category,ref,body,followup) values($1,$2,'removal',$3,'Photo hidden. Private original due for deletion within 24 hours unless an active job requires review. Signed print copies are separate.',now()+interval '24 hours')",
    [ticket, user.id, key],
  );
  await db.query("insert into pp_queue(id,kind,body) values($1,'purge',$2)", [
    ticket,
    { userId: user.id, asset: key, file: asset.file_id },
  ]);
  await audit(db, user.id, "photo.removed", key, { ticket, orders: linked.orders.length });
  return { removed: true, ticket };
}
// Remove only a local photo explicitly removed by its owner. Retention copies have different IDs.
// Set an idempotent tombstone on the same transaction as case closure. Retry after a crash is safe.
export async function purgeTick() {
  if (process.env.PP_S3_BUCKET) return 0;
  return tx(async (db) => {
    const tasks = (
      await db.query(
        "select id,body from pp_queue where kind='purge' and done is null and available<=now() order by available for update skip locked limit 8",
      )
    ).rows;
    for (const t of tasks) {
      const { userId, asset, file } = t.body;
      const found = (
        await db.query(
          "select 1 from assets a join files f on f.id=a.file_id where a.user_id=$1 and f.user_id=$1 and a.id=$2 and f.id=$3 and a.deleted and f.private and a.kind='photo' for update",
          [userId, asset, file],
        )
      ).rowCount;
      need(found && /^[a-f0-9-]{36}$/.test(file), "Review deletion reference.", 409);
      const pending = (
        await db.query(
          "select 1 from creative_jobs where user_id=$1 and (source_id=$2 or reference_id=$2) and status not in ('failed','done')",
          [userId, asset],
        )
      ).rowCount;
      if (pending) {
        await db.query(
          "update pp_queue set available=now()+interval '10 minutes',attempts=attempts+1,failed='waiting on linked job' where id=$1",
          [t.id],
        );
        continue;
      }
      try {
        await unlink(path.join(root, "objects", file.slice(0, 2), file));
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT") {
          await db.query(
            "update pp_queue set available=now()+interval '10 minutes',attempts=attempts+1,failed='retry local removal' where id=$1",
            [t.id],
          );
          continue;
        }
      }
      await db.query("update files set deleted=true where id=$1", [file]);
      const msg =
        "The original photo was removed from active storage. Purchased designs, signed orders and offline backups have separate retention.";
      await db.query("update pp_tickets set status='closed',reply=$2,updated_at=now() where id=$1", [
        t.id,
        msg,
      ]);
      await db.query("update pp_queue set done=now(),failed=null where id=$1", [t.id]);
      await audit(db, userId, "photo.purged", asset);
      await notify(db, userId, "privacy", msg, "/account/#support");
    }
    return tasks.length;
  });
}
