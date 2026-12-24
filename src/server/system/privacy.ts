import { wallet } from "./moneyLedger";
import { tx, type DB, type User, need, erasePrivate, audit, notify, id } from "./db";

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
    `select id,kind from creative_projects where user_id=$1 and (data->>'sourceId'=$2 or data->>'referenceId'=$2)
     union all select id,'project' from pp_projects where user_id=$1 and (asset_id=$2 or role_id in
     (select id from pp_project_roles where user_id=$1 and reference_id=$2))`,
  );
  const boxes = await rows("select id,tier from pp_box_drafts where user_id=$1 and strpos(body::text,$2)>0");
  const designs = await rows(
    `select id,status,expires_at,unlocked_at,not exists(select 1 from pp_audit log
       join creative_files cf on log.ref=cf.file_id and cf.job_id=j.id where log.action='file.download' and log.user_id=j.user_id)
       as no_download from creative_jobs j where user_id=$1 and (source_id=$2 or reference_id=$2)`,
  );
  const orders = await rows(
    `select distinct order_id from pp_box_signatures where signer=$1 and (doc->'files' ? $2 or exists(
       select 1 from assets a where a.user_id=$1 and a.details->>'source'=$2 and doc->'files' ? a.id))`,
  );
  const grants = await rows(
    "select id,expiry from pp_consents where purpose='gallery' and user_id=$1 and revoked is null and expiry>now() and ref in (select id from assets where user_id=$1 and details->>'source'=$2)",
  );
  return { projects, boxes, designs, orders, grants, balance:await wallet(db,user.id),
    unclaimed:designs.filter(d=>d.unlocked_at && d.no_download && d.expires_at>new Date()).length };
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
    `update pp_consents set revoked=now() where user_id=$1 and revoked is null and (
      (purpose='private-storage' and ref=$2)
      or (purpose='character' and ref in (select id from pp_project_roles where user_id=$1 and reference_id=$2))
      or (purpose='creative' and ref in (select id from creative_jobs where user_id=$1 and (source_id=$2 or reference_id=$2)))
      or (purpose='gallery' and ref in (select id from assets where user_id=$1 and
          (details->>'source'=$2 or id in (select art_id from creative_jobs where user_id=$1 and reference_id=$2)))))`,
    [user.id, key],
  );
  await db.query(
    "update pp_posts set state='offline' where published->>'grant' in (select id from pp_consents where user_id=$1 and revoked is not null)",
    [user.id],
  );
  // An unpurchased preview has no independent entitlement. Signed production masters
  // and purchased collections have separate file IDs and are never touched here.
  const trials = (await db.query(`update creative_jobs set expires_at=now(),warned=true
    where user_id=$1 and (source_id=$2 or reference_id=$2) and mode='trial' and unlocked_at is null
    and status='done' and expires_at>now() returning id`, [user.id,key])).rows.map(r=>r.id);
  if (trials.length) {
    await db.query("update creative_files set expires_at=now() where job_id=any($1::text[])",[trials]);
    await db.query("update assets set deleted=true where user_id=$1 and kind='art' and details->>'jobId'=any($2::text[])",[user.id,trials]);
  }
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
// Remove only a private photo explicitly removed by its owner. Retention copies have different IDs.
// Set an idempotent tombstone on the same transaction as case closure. Retry after a crash is safe.
export async function purgeTick() {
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
        await erasePrivate(file);
      } catch {
        await db.query(
          "update pp_queue set available=now()+interval '10 minutes',attempts=attempts+1,failed='retry private removal' where id=$1",
          [t.id],
        );
        continue;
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

// Expire only job-owned files. Commit the loss of access before touching object storage.
// A crash between erase and acknowledgement is harmless because erase accepts a missing object.
export async function expireArtwork() {
  await tx(async db => {
    const due = (await db.query(`select cf.file_id, j.id, j.user_id from creative_files cf
      join creative_jobs j on j.id=cf.job_id join files f on f.id=cf.file_id and f.user_id=j.user_id
      where not f.deleted and cf.expires_at<=now() and
        ((j.status='done' and j.expires_at<=now()) or j.status='failed')
      order by cf.expires_at,cf.file_id limit 32 for update of j,cf,f skip locked`)).rows;
    for (const r of due) {
      const key = r.file_id;
      await db.query("update files set private=true,deleted=true where id=$1 and user_id=$2",[key,r.user_id]);
      await db.query("update assets set deleted=true where file_id=$1 and user_id=$2 and kind='art'",[key,r.user_id]);
      await db.query("insert into pp_queue(id,kind,body) values($1,'expired-file',$2)",[id(),{file:key,user:r.user_id,job:r.id}]);
    }
    await db.query("delete from challenges where expires<now()-interval '1 day'");
    await db.query("delete from sessions where expires<=now()");
    await db.query("delete from pp_limits where expires<now()-interval '1 day'");
  });
  return tx(async db => {
    const batch = (await db.query(`select id,body from pp_queue where kind='expired-file' and available<=now()
      and done is null order by available limit 32 for update skip locked`)).rows;
    for (const t of batch) {
      const {file,user,job}=t.body;
      const match=await db.query(`select 1 from files f join creative_files cf on cf.file_id=f.id
        where f.id=$1 and f.user_id=$2 and cf.job_id=$3 and f.deleted and f.private`,[file,user,job]);
      need(match.rowCount,"Review expiry request.",409);
      try { await erasePrivate(file); }
      catch {
        await db.query("update pp_queue set failed='retry expiry',attempts=attempts+1,available=now()+interval '10 minutes' where id=$1",[t.id]);
        continue;
      }
      await db.query("update pp_queue set failed=null,done=now() where id=$1",[t.id]);
      await audit(db,user,"artwork.expired",job,{file});
    }
    return batch.length;
  });
}
