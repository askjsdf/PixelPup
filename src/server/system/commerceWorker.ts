import { tx, need, id, readFile, audit, type DB, type User } from "./db";
import { paymentState } from "./money";
import {
  admin,
  activeCase,
  gate,
  requireSupply,
  record,
  signed,
  lockOrder,
  type Row,
} from "./commerceShared";
import { archive, buildPacks, hash } from "./commercePrint";
import { zipSync, strToU8 } from "fflate";

export async function funded(db: DB, r: Row) {
  await db.query("select id from money_payments where id=$1 for update", [r.payment]);
  const p = await paymentState(db, r.payment);
  const block = (
    await db.query(
      "select 1 from money_receipts r join money_payments p on p.accepted=r.id where p.id=$1 and r.dispute not in ('none','won')",
      [r.payment],
    )
  ).rowCount;
  need(
    r.paid_at &&
      !block &&
      !p.inFlight &&
      p.amount === r.total &&
      ["paid", "partial"].includes(p.status) &&
      !r.data.hold &&
      !r.data.current.block &&
      r.stage !== "cancelled",
    "Order on hold. Check payment, supply and open requests.",
    409,
  );
}
export async function packs(db: DB, r: Row) {
  return (
    await db.query("select * from pp_box_packs where order_id=$1 and run=$2 order by factory", [
      r.id,
      r.data.current.run,
    ])
  ).rows;
}
export function workerAddress(factory: string) {
  return factory === "A" ? "factory@pixelpup.test" : factory === "B" ? "factoryb@pixelpup.test" : "";
}
export async function verifyPack(db: DB, row: Row, p: any) {
  const bytes = await readFile(db, row.user_id, p.file_id);
  need(hash(bytes) === p.digest, "The workshop file could not be verified.", 409);
  return bytes;
}
async function pick() {
  return tx(async (db) => {
    const job = (
      await db.query(`select * from pp_box_jobs where status='queued' or (status='working' and expires_at<clock_timestamp())
   order by created_at for update skip locked limit 1`)
    ).rows[0];
    if (!job) return;
    const row: Row = (await db.query("select * from pp_box_orders where id=$1", [job.order_id])).rows[0];
    if (
      !row?.paid_at ||
      row.stage !== "review" ||
      row.revision !== job.version ||
      row.data.current.run !== job.run
    ) {
      await db.query("update pp_box_jobs set status='obsolete' where id=$1", [job.id]);
      return;
    }
    job.lease = id();
    await db.query(
      "update pp_box_jobs set status='working',attempts=attempts+1,expires_at=clock_timestamp()+interval '8 minutes',lease=$2,error=null where id=$1",
      [job.id, job.lease],
    );
    return { job, row };
  });
}
async function processOne() {
  const work = await pick();
  if (!work) return false;
  const { row, job } = work;
  try {
    const doc = await tx((db) => signed(db, row));
    const output = await buildPacks(doc, row.id, row.revision, job.run, job.assigned, (file) =>
      tx((db) => readFile(db, row.user_id, file)),
    );
    await tx(async (db) => {
      const latest = await lockOrder(db, row.id);
      const active =
        latest.stage === "review" && latest.revision === row.revision && latest.data.current.run === job.run;
      const update = await db.query(
        `update pp_box_jobs set status=$1,expires_at=null where id=$2 and lease=$3 and status='working'`,
        [active ? "ready" : "obsolete", job.id, job.lease],
      );
      if (!active || !update.rowCount) return;
      await db.query(
        "delete from pp_box_packs where order_id=$1 and run=$2 and received_at is null and expires_at is null",
        [row.id, job.run],
      );
      for (const p of output) {
        const file = await archive(db, row.user_id, p.bytes, "application/zip", "SIMULATION-production.zip");
        await db.query(
          "insert into pp_box_packs(id,order_id,run,factory,file_id,digest) values($1,$2,$3,$4,$5,$6)",
          [id(), row.id, job.run, p.factory, file, p.digest],
        );
      }
      await record(db, "worker", latest, "packages-ready", undefined, {
        factories: output.map((p) => p.factory),
      });
    });
  } catch (error) {
    await tx(async (db) => {
      const why = error instanceof Error ? error.message.slice(0, 320) : "Production render failed";
      const update = await db.query(
        "update pp_box_jobs set status='failed',expires_at=null,error=$3 where id=$1 and lease=$2 and status='working'",
        [job.id, job.lease, why],
      );
      if (update.rowCount) await audit(db, null, "commerce.renderFailed", row.id, { run: job.run, why });
    });
  }
  return true;
}
// Refund tickets remain open while the gateway has no final decision.
export async function settleCase(db: DB, row: Row) {
  const ticket = activeCase(row);
  if (ticket?.status !== "refund" || !ticket.refund) return;
  const refund = (await db.query("select state from money_refunds where id=$1", [ticket.refund])).rows[0];
  if (!refund || !["succeeded", "declined", "failed"].includes(refund.state)) return;
  if (refund.state === "succeeded") {
    ticket.status = "closed";
    if (ticket.kind === "cancel") row.stage = "cancelled";
    row.data.hold = "";
    await record(db, "worker", row, "refund-complete", "Your practice refund is complete.");
  } else {
    ticket.status = "review";
    ticket.notes.push("Refund " + refund.state + ". Our team will check the next step.");
    await record(db, "worker", row, "refund-help", "Your refund needs another review.");
  }
}
export async function commerceTick() {
  await tx(async (db) => {
    const rows = await db.query(`select o.* from pp_box_orders o where exists (
    select 1 from jsonb_array_elements(o.data->'cases') c join money_refunds r on r.id=c->>'refund'
    where c->>'status'='refund' and r.state in ('succeeded','declined','failed')) limit 8 for update skip locked`);
    for (const row of rows.rows) await settleCase(db, row);
    const expired = await db.query(`select o.* from pp_box_orders o join money_payments p on p.id=o.payment 
   where o.stage='awaiting' and p.status='closed' limit 8 for update of o skip locked`);
    for (const row of expired.rows) {
      row.stage = "cancelled";
      await record(
        db,
        "worker",
        row,
        "checkout-closed",
        "Practice checkout closed. You can start again from your draft.",
      );
    }
  });
  return processOne();
}

async function file(db: DB, user: User, key: string) {
  const pack = (await db.query("select order_id from pp_box_packs where id=$1", [key])).rows[0];
  need(pack, "Workshop package not found.", 404);
  const { row, doc, cfg } = await gate(db, pack.order_id);
  requireSupply(doc.proofs.config, cfg);
  await funded(db, row);
  const p = (await packs(db, row)).find((p) => p.id === key);
  need(
    p && p.expires_at?.getTime() > Date.now() && !p.revoked && ["released", "producing"].includes(row.stage),
    "This download has expired or was stopped.",
    403,
  );
  if (user.role === "factory")
    need(
      p.issued_to === user.email && p.issued_to === workerAddress(p.factory),
      "This package belongs to a different workshop.",
      403,
    );
  else admin(user);
  const bytes = await verifyPack(db, row, p);
  await db.query("update pp_box_packs set received_at=coalesce(received_at,clock_timestamp()) where id=$1", [
    key,
  ]);
  await record(db, user.id, row, "download", undefined, { factory: p.factory, id: key, digest: p.digest });
  return {
    name: "SIMULATION-" + row.id + "-v" + row.revision + "-" + key + ".zip",
    mime: "application/zip",
    bytes,
    factory: p.factory,
    order: row.id,
    version: row.revision,
    digest: p.digest,
  };
}
export async function commerceFile(
  user: User,
  key: string,
): Promise<{ name: string; mime: string; bytes: Buffer }> {
  need(process.env.PP_MODE === "local", "Private rehearsal only.", 403);
  if (key.startsWith("evidence-"))
    return tx(async (db) => {
      admin(user);
      const [orderId, ref] = key.slice(9).split("/");
      const row = await lockOrder(db, orderId);
      need(
        ref &&
          ([row.data.current, ...row.data.tracking].some((t) => t.checked?.image === ref) ||
            row.data.cases.some((c) => c.image === ref)),
        "No evidence.",
        404,
      );
      await audit(db, user.id, "commerce.evidence", row.id);
      return {
        name: "SIMULATION-" + ref + ".jpg",
        bytes: await readFile(db, row.user_id, ref),
        mime: "image/jpeg",
      };
    });
  if (!key.includes(",")) return tx((db) => file(db, user, key));
  return tx(async (db) => {
    admin(user);
    const ids = [...new Set(key.split(","))].sort();
    need(ids.length <= 6, "Select up to six packages per download.");
    const entries: Record<string, Uint8Array> = {};
    const manifest: any[] = [];
    let bytes = 0;
    let factory: string | undefined;
    for (const item of ids) {
      const bundle = await file(db, user, item);
      factory ??= bundle.factory;
      need(factory === bundle.factory, "Download one workshop at a time.");
      bytes += bundle.bytes.length;
      need(bytes < 160 * 1024 * 1024, "Split this download into smaller batches.");
      const path =
        "factory-" +
        encodeURIComponent(bundle.factory) +
        "/" +
        bundle.order +
        "/v" +
        bundle.version +
        "/" +
        bundle.name;
      entries[path] = bundle.bytes;
      manifest.push({ file: path, sha256: bundle.digest });
    }
    entries["manifest.json"] = strToU8(JSON.stringify(manifest, null, 2));
    entries["README.txt"] = strToU8("SIMULATION ONLY. NO PRODUCTION. " + ids.length + " workshop orders.");
    return {
      name: "SIMULATION-workshop.zip",
      mime: "application/zip",
      bytes: Buffer.from(zipSync(entries, { level: 0 })),
    };
  });
}
