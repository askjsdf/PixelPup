// Offline PGlite + local object + independent SQLite merchant snapshot.
// No external services. Only the synthetic drill opens ephemeral loopback listeners.
import { PGlite } from "@electric-sql/pglite";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import { createRequire } from "node:module";
import { fork, spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import path from "node:path";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import assert from "node:assert/strict";

process.umask(0o077);
const dirOpts = { mode: 0o700 };
const fileOpts = { mode: 0o600, flag: "wx", flush: true };
const uid = process.getuid?.();
const uidPattern = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/;
const { join } = path;
const has = (file) => !!fs.lstatSync(file, { throwIfNoEntry: false });
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const write = (file, body) => fs.writeFileSync(file, body, fileOpts);
function guard(ok, message) {
  if (!ok) throw new Error(message);
}
function privateDir(folder) {
  const st = fs.lstatSync(folder);
  guard(st.isDirectory() && st.uid === uid && (st.mode & 0o077) === 0, "Private directory required.");
}
function plain(file) {
  const st = fs.lstatSync(file);
  guard(st.isFile() && st.uid === uid && st.nlink === 1, "Refusing links or special files.");
  return st;
}
function hashFile(file) {
  plain(file);
  const h = createHash("sha256");
  const buf = Buffer.allocUnsafe(256 * 1024);
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    for (;;) {
      const n = fs.readSync(fd, buf);
      if (!n) return h.digest("hex");
      h.update(buf.subarray(0, n));
    }
  } finally {
    fs.closeSync(fd);
  }
}
// The selection never includes the vault itself, sockets, ephemeral gateway
// credentials, exported data, test runs, logs, or any external cloud store.
function inventory(base) {
  privateDir(base);
  const records = [];
  function visit(rel) {
    const name = join(base, rel);
    const st = fs.lstatSync(name);
    guard(st.uid === uid && !st.isSymbolicLink(), "Unexpected file owner or link.");
    if (st.isDirectory()) {
      records.push({ rel, dir: true });
      const children = fs.readdirSync(name).sort();
      for (const child of children) visit(join(rel, child));
    } else {
      records.push({ rel, size: st.size, sha256: hashFile(name) });
    }
  }
  // Pre-S2 archives may contain a legacy staff.key. Keep them restorable.
  // Newly enrolled staff credentials never enter business backups.
  const keys = has(join(base, "staff.key")) ? ["runtime.key", "staff.key"] : ["runtime.key"];
  for (const name of ["pg-lite", ...keys]) visit(name);
  for (const name of keys) {
    const st = plain(join(base, name));
    guard(st.size >= 16 && (st.mode & 0o077) === 0, "Missing or insecure local key.");
  }
  plain(join(base, "pg-lite", "PG_VERSION"));
  plain(join(base, "pg-lite", "global", "pg_control"));
  if (has(join(base, "objects"))) visit("objects");
  if (has(join(base, "gateway"))) {
    const folder = join(base, "gateway");
    privateDir(folder);
    const names = fs.readdirSync(folder);
    guard(
      names.every((n) => n === "payments.sqlite"),
      "Gateway still active or uncheckpointed. Stop it cleanly first.",
    );
    if (names.length) {
      records.push({ rel: "gateway", dir: true });
      visit(join("gateway", "payments.sqlite"));
    }
  }
  return records;
}
function compare(actual, expected) {
  guard(JSON.stringify(actual) === JSON.stringify(expected), "Snapshot integrity check failed.");
}
function clone(source, target, known) {
  // Use the live, recursively validated tree. Never trust paths from a manifest.
  const current = inventory(source);
  compare(current, known);
  fs.mkdirSync(target, dirOpts); // exclusive
  for (const item of current) {
    const out = join(target, item.rel);
    if (item.dir) fs.mkdirSync(out, dirOpts);
    else {
      fs.copyFileSync(join(source, item.rel), out, fs.constants.COPYFILE_EXCL);
      fs.chmodSync(out, 0o600);
      const fd = fs.openSync(out, "r");
      try {
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
    }
  }
  compare(inventory(target), known);
  compare(inventory(source), known);
}
function vault(root, create = false) {
  privateDir(root);
  const folder = join(root, "recovery");
  if (create && !has(folder)) fs.mkdirSync(folder, dirOpts);
  privateDir(folder);
  return folder;
}
function offline(root, callback) {
  privateDir(root);
  const lock = join(root, "embedded.pid");
  guard(!has(lock), "PGlite lock exists. Stop the app cleanly first.");
  guard(!has(join(root, "gateway", "service.json")), "Gateway is still running.");
  // Same interlock that openEmbedded() uses. Never break an existing lock.
  write(lock, String(process.pid));
  const stat = plain(lock);
  try {
    return callback();
  } finally {
    if (has(lock) && fs.lstatSync(lock).ino === stat.ino) fs.unlinkSync(lock);
  }
}
function backup(root) {
  return offline(root, () => {
    const files = inventory(root);
    const id = randomUUID();
    const folder = join(vault(root, true), "backup-" + id);
    fs.mkdirSync(folder, dirOpts);
    clone(root, join(folder, "image"), files);
    const manifest = JSON.stringify({ format: 1, id, at: new Date().toISOString(), files });
    write(join(folder, "manifest.json"), manifest);
    write(join(folder, "complete.sha256"), digest(manifest));
    return { id, files: files.length };
  });
}
function verify(root, id) {
  guard(uidPattern.test(id), "A valid backup ID is required.");
  const folder = join(vault(root), "backup-" + id);
  privateDir(folder);
  const read = (name) => {
    const file = join(folder, name);
    plain(file);
    return fs.readFileSync(file, "utf8");
  };
  const manifest = read("manifest.json");
  guard(digest(manifest) === read("complete.sha256"), "Incomplete backup or corrupt manifest.");
  const parsed = JSON.parse(manifest);
  guard(parsed.format === 1 && parsed.id === id, "Unknown snapshot format or ID.");
  const image = join(folder, "image");
  compare(inventory(image), parsed.files);
  return { image, files: parsed.files, at: parsed.at };
}

async function inspectRestored(copy) {
  const db = await PGlite.create(join(copy, "pg-lite"));
  let sqlite;
  try {
    const count = async (table) => (await db.query("select count(*)::int n from " + table)).rows[0].n;
    const objects = (await db.query("select id,size,digest from files where not deleted")).rows;
    for (const row of objects) {
      guard(uidPattern.test(row.id), "Unexpected object ID.");
      const file = join(copy, "objects", row.id.slice(0, 2), row.id);
      guard(
        has(file) && plain(file).size === row.size && hashFile(file) === row.digest,
        "Missing or corrupt local object.",
      );
    }
    const users = await count("users"),
      orders = await count("pp_box_orders");
    const receipts = (await db.query("select id,amount,currency from money_receipts")).rows;
    const returns = (await db.query("select id,receipt_id,amount from money_refunds where state='succeeded'"))
      .rows;
    const badBalances = (
      await db.query(
        "select count(*)::int n from money_batches where issued<>available+reserved+frozen+spent+withdrawn",
      )
    ).rows[0].n;
    guard(badBalances === 0, "Credit batches failed verification.");
    const sqliteFile = join(copy, "gateway", "payments.sqlite");
    guard(
      has(sqliteFile) || (!(await count("money_attempts")) && !receipts.length && !returns.length),
      "Merchant database missing.",
    );
    let transfers = 0;
    if (has(sqliteFile)) {
      sqlite = new DatabaseSync(sqliteFile, { readOnly: true });
      guard(sqlite.prepare("PRAGMA integrity_check").get().integrity_check === "ok", "SQLite check failed.");
      transfers = sqlite.prepare("select count(*) n from transfers").get().n;
      const lookup = sqlite.prepare("select payload from transfers where id=?");
      for (const row of receipts) {
        const r = JSON.parse(lookup.get(row.id)?.payload || "null");
        guard(
          r?.kind === "charge" &&
            r.status === "success" &&
            r.amount === row.amount &&
            r.currency === row.currency,
          "Merchant receipt mismatch.",
        );
      }
      const refunded = sqlite.prepare("select payload from transfers where attempt=? and kind='refund'");
      for (const row of returns) {
        const r = JSON.parse(refunded.get(row.id)?.payload || "null");
        guard(
          r?.status === "success" && r.amount === row.amount && r.receipt === row.receipt_id,
          "Merchant refund mismatch.",
        );
      }
    }
    const staff = (await db.query("select to_regclass('public.pp_staff_sessions') is not null as present")).rows[0].present;
    await db.exec("begin; delete from sessions; delete from challenges;" +
      (staff ? "delete from pp_staff_sessions;" : "") + "commit;");
    return {
      users,
      orders,
      objects: objects.length,
      receipts: receipts.length,
      refunds: returns.length,
      transfers,
    };
  } finally {
    sqlite?.close();
    await db.close();
  }
}
async function restore(root, id) {
  const snapshot = verify(root, id);
  const copyId = randomUUID();
  const copy = join(vault(root), "restore-" + copyId);
  clone(snapshot.image, copy, snapshot.files);
  const result = await inspectRestored(copy);
  const record = { id, copyId, verifiedAt: new Date().toISOString(), ...result };
  write(join(copy, "verified.json"), JSON.stringify(record));
  return record;
}
// Each half of E12 runs in a fresh process so the database pool, data-directory
// bindings and gateway credentials can never leak from the source into its copy.
async function exercise(root, stage) {
  const child = fork(new URL(import.meta.url), ["fixture"], {
    execArgv: ["--import", "tsx"],
    env: {
      PATH: process.env.PATH,
      TMPDIR: os.tmpdir(),
      PP_MODE: "local",
      PP_TEST: "1",
      PP_DATA_DIR: root,
      PP_DRILL_STAGE: stage,
    },
  });
  const [code] = await once(child, "exit");
  guard(code === 0, "Isolated " + stage + " drill failed.");
}

async function fixture() {
  const root = process.env.PP_DATA_DIR;
  const replay = process.env.PP_DRILL_STAGE === "replay";
  const base = replay ? path.dirname(path.dirname(root)) : root;
  guard(
    process.send &&
      process.env.PP_TEST === "1" &&
      process.env.PP_MODE === "local" &&
      ["seed", "replay"].includes(process.env.PP_DRILL_STAGE) &&
      path.resolve(os.tmpdir()) === path.dirname(base) &&
      /^pp-offline-drill-[A-Za-z0-9]{6}$/.test(path.basename(base)),
    "Fixtures require a fresh, private drill directory.",
  );
  privateDir(base);
  if (replay) {
    privateDir(join(base, "recovery"));
    guard(
      path.dirname(root) === join(base, "recovery") &&
        /^restore-[a-f0-9-]{36}$/.test(path.basename(root)) &&
        has(join(root, "verified.json")),
      "Only a verified isolated copy may be replayed.",
    );
  }
  privateDir(root);
  const { openEmbedded } = await import("./embedded.mjs");
  const close = await openEmbedded(root, [], false);
  const load = createRequire(import.meta.url);
  const { pool, tx, id, putFile, readFile } = load("../../src/server/system/db.ts");
  const { money, moneyTick, wallet } = load("../../src/server/system/money.ts");
  const { sandboxCall } = load("../../src/server/system/moneyProvider.ts");
  const { commerce, commerceTick, commerceFile } = load("../../src/server/system/commerce.ts");
  const { digest: signDigest } = load("../../src/server/system/commercePrint.ts");
  const { mailTick } = load("../../src/server/system/queue.ts");
  const { account, personalFile } = load("../../src/server/system/accounts.ts");
  const { ops, publicPreview, posts } = load("../../src/server/system/ops.ts");
  const { unzipSync, strFromU8 } = load("fflate");
  const sharp = load("sharp");
  const gateway = spawn(process.execPath, ["--import", "tsx", "scripts/system/money-gateway.ts"], {
    env: { PATH: process.env.PATH, PP_MODE: "local", PP_DATA_DIR: root },
    stdio: ["ignore", "ignore", "inherit"],
  });
  const rows = async (sql, args = []) => (await tx((db) => db.query(sql, args))).rows;
  const one = async (sql, args) => (await rows(sql, args))[0];
  try {
    let ready = false;
    for (let n = 0; n < 80 && !ready; n++) {
      try {
        ready = !!(await sandboxCall("ping"));
      } catch {
        await delay(100);
      }
    }
    guard(ready, "Synthetic gateway did not start.");
    const buyer = await one("select * from users where email='spot@drill.test'");
    if (!replay) {
      await rows(
        "insert into users(id,email,role) values($1,'owner@pixelpup.test','owner'),($2,'factory@pixelpup.test','factory')",
        [id(), id()],
      );
    }
    const admin = await one("select * from users where role='owner'");
    const factory = await one("select * from users where role='factory'");
    const call = (op, data, as = buyer) => commerce("commerce." + op, data, as);
    if (!replay) {
      await rows(
        "insert into pp_staff_sessions(token,user_id,role,credential_id,expires_at) values ('test',$1,'owner','fixture',now()+interval '1 hour')",
        [admin.id],
      );
      // A generated solid square fulfils the image format and size checks.
      // No customer library, model, photography or external artwork is used.
      const photo = await sharp({ create: { width: 1350, height: 1350, channels: 3, background: "#25aab8" } })
        .png()
        .toBuffer();
      const main = id(),
        pet = id(),
        art = id();
      await tx(async (db) => {
        const file = await putFile(db, buyer.id, photo, "image/png", "synthetic.png");
        const preview = await putFile(db, buyer.id, photo, "image/png", "example.png");
        await db.query("insert into pets(id,user_id,name) values($1,$2,'Spot')", [pet, buyer.id]);
        await db.query(
          "with sample as (insert into assets(id,user_id,pet_id,file_id,kind,printable,label) values($1,$2,$3,$4,'photo',true,'Sample') returning id,user_id) insert into pp_consents(id,user_id,purpose,ref,version) select id,user_id,'private-storage',id,'test-fixture' from sample",
          [main, buyer.id, pet, file],
        );
        await db.query(
          "insert into assets(id,user_id,pet_id,file_id,kind,printable,label,details) values($1,$2,$3,$4,'art',true,'Preview',$5)",
          [art, buyer.id, pet, preview, { previewId: preview }],
        );
      });
      const grant = await tx((db) => account(db, "account.grant", { id: art, confirm: true }, buyer));
      const post = await tx((db) =>
        ops(
          db,
          "ops.post",
          {
            type: "gallery",
            mode: "publish",
            grant: grant.id,
            title: "Test",
            body: "Mock portrait",
            alt: "Sample square",
          },
          admin,
        ),
      );
      assert.ok((await tx((db) => publicPreview(db, post.id))).length > 0);
      await tx((db) => account(db, "account.revoke", { id: grant.id }, buyer));
      const d = await call("save", {
        body: { pet, tier: "core", main, color: "coral", note: "Drill only", items: {}, faces: {} },
      });
      const preview = await call("proof", d);
      const approvals = Object.fromEntries(preview.rows.map((r) => [r.key, r.hash]));
      const address = {
        recipient: "Test User",
        street: "1 Example St",
        city: "Test City",
        state: "CA",
        zip: "90210",
        country: "US",
      };
      const q = await call("quote", { ...d, address, approvals });
      const order = await call("sign", { quote: q.id, agree: true });
      assert.equal(
        (await money("money.pay", { id: order.payment, outcome: "success" }, buyer)).status,
        "paid",
      );
      await commerceTick();
      const info = await call("adminOrder", { id: order.id }, admin);
      assert.equal(info.job?.status, "ready");
      const act = (action, args = {}) => call("act", { id: order.id, run: info.run, action, ...args }, admin);
      for (const face of info.faces)
        await act("inspect", {
          face: face.key,
          hash: info.proofs.find((r) => r.key === face.key).hash,
          confirm: true,
        });
      await act("release");
      const issued = await call("adminOrder", { id: order.id }, admin);
      assert.equal(issued.packs.length, 2);
      const pack = issued.packs.find((p) => p.factory === "A");
      assert.equal(digest((await commerceFile(factory, pack.id)).bytes), pack.digest);
      const ticket = await call("service", { id: order.id, kind: "cancel", reason: "Stop synthetic order" });
      await act("stop", { factory: "A", reason: "Confirmed rehearsal stop" });
      await act("resolve", { ticket: ticket.id, decision: "approve", reason: "Approved after stop" });
      const request = await call("order", { id: order.id });
      await money(
        "money.decide",
        { id: request.ticket.refund, memo: "Practice refund only", outcome: "success" },
        admin,
      );
      await commerceTick();
      assert.equal((await call("order", { id: order.id })).stage, "cancelled");
      await moneyTick();
      while (await mailTick()) {}
      assert.ok((await one("select count(*)::int n from pp_mail")).n > 0);
      console.log(
        "E12 • synthetic proof signed, two workshop ZIPs produced, stop confirmed, refund completed, gallery consent withdrawn",
      );
      return;
    }
    const order = await one("select * from pp_box_orders");
    const sign = await one("select * from pp_box_signatures where order_id=$1", [order.id]);
    assert.equal(signDigest(sign.doc), sign.digest);
    assert.equal(order.revision, sign.version);
    assert.equal(order.stage, "cancelled");
    const payment = await one("select * from money_payments where id=$1", [order.payment]);
    assert.equal(payment.status, "refunded");
    const refund = await one("select * from money_refunds where payment_id=$1", [order.payment]);
    assert.equal(refund.amount, payment.amount);
    assert.equal(refund.state, "succeeded");
    const attempt = await one("select * from money_attempts where payment_id=$1", [payment.id]);
    const packs = await rows("select * from pp_box_packs where order_id=$1 order by factory", [order.id]);
    assert.equal(packs.length, 2);
    assert.ok(packs[0].received_at);
    for (const pack of packs) {
      assert.ok(pack.revoked);
      const bytes = await tx((db) => readFile(db, buyer.id, pack.file_id));
      assert.equal(digest(bytes), pack.digest);
      const zip = unzipSync(bytes);
      const manifest = JSON.parse(strFromU8(zip["SIMULATION.json"]));
      assert.ok(manifest.pieces.length > 0);
      for (const face of manifest.pieces) {
        assert.equal(face.factory, pack.factory);
        assert.equal(digest(zip[face.piece + "/" + face.side + ".png"]), face.sha256);
      }
    }
    const post = await one("select * from pp_posts where type='gallery'");
    const consent = await one("select * from pp_consents where purpose='gallery'");
    const privacy = async () => {
      assert.ok(consent.revoked);
      assert.equal(post.state, "offline");
      assert.equal((await tx(posts)).length, 0);
      await assert.rejects(
        tx((db) => publicPreview(db, post.id)),
        { status: 404 },
      );
      await assert.rejects(
        tx((db) => publicPreview(db, consent.id, admin)),
        { status: 404 },
      );
      await assert.rejects(call("order", { id: order.id }, factory));
      await assert.rejects(commerceFile(factory, packs[0].id), { status: 409 });
      await assert.rejects(personalFile(buyer, packs[0].file_id), { status: 404 });
    };
    await privacy();
    const fingerprint = async () => {
      const tables = [
        "pp_box_orders",
        "pp_box_signatures",
        "pp_box_packs",
        "pp_box_jobs",
        "pp_box_events",
        "money_payments",
        "money_attempts",
        "money_receipts",
        "money_refunds",
        "money_batches",
        "money_moves",
        "pp_mail",
        "pp_notifications",
        "pp_consents",
        "pp_posts",
      ];
      const facts = [];
      for (const table of tables) facts.push(await rows("select * from " + table + " order by 1"));
      return digest(JSON.stringify(facts));
    };
    const original = await fingerprint();
    const mail = await one("select id,attempts from pp_queue where done is not null and attempts<5 limit 1");
    assert.ok(mail);
    await rows("update pp_queue set done=null,available=now(),lease=null where id=$1", [mail.id]);
    assert.equal(await mailTick(), 1);
    assert.equal(
      (await one("select attempts from pp_queue where id=$1 and done is not null", [mail.id])).attempts,
      mail.attempts + 1,
    );
    assert.equal(await mailTick(), 0);
    const priorEvents = (await one("select count(*)::int n from money_events")).n;
    for (const ref of [attempt.id, refund.id])
      await money("money.fault", { id: ref, fault: "replay" }, admin);
    await moneyTick();
    assert.equal(
      (await one("select count(*)::int n from money_events where processed_at is not null")).n,
      priorEvents + 2,
    );
    assert.equal((await sandboxCall("lookup", { attempt: attempt.id })).length, 1);
    assert.equal((await sandboxCall("lookup", { attempt: refund.id })).length, 1);
    assert.equal(
      (await one("select count(*)::int n from pp_box_jobs where status in ('queued','working')")).n,
      0,
    );
    await commerceTick();
    assert.equal((await tx((db) => wallet(db, buyer.id))).available, 12);
    assert.equal(await fingerprint(), original);
    await privacy();
    console.log(
      "PASS • E12 • 1 mail retry + 2 historical events processed, no duplicate mail, order, pack, transfer or credit • 2 ZIP manifests and every face verified • revoked access denied",
    );
  } finally {
    if (gateway.exitCode === null && gateway.signalCode === null) {
      gateway.kill("SIGTERM");
      await once(gateway, "exit");
    }
    await pool.end();
    // Let the socket adapter finish its asynchronous detach hooks before closing PGlite.
    await delay(100);
    await close();
  }
}

async function drill() {
  // No host database, service URLs, credentials or user photos are passed to the drill.
  const root = fs.mkdtempSync(join(os.tmpdir(), "pp-offline-drill-"));
  try {
    privateDir(root);
    write(join(root, "runtime.key"), randomBytes(32).toString("hex"));
    const db = await PGlite.create(join(root, "pg-lite"));
    const owner = randomUUID(),
      object = randomUUID(),
      payment = randomUUID(),
      attempt = randomUUID(),
      receipt = randomUUID();
    const bytes = Buffer.from("Synthetic recovery fixture");
    try {
      for (const migration of ["core", "money", "creative", "commerce"]) {
        await db.exec(fs.readFileSync(join("scripts", "system", migration + ".sql"), "utf8"));
      }
      await db.query("insert into users(id,email) values ($1,'spot@drill.test')", [owner]);
      await db.query(
        "insert into sessions(token,user_id,expires) values('fixture',$1,now()+interval '1 day')",
        [owner],
      );
      await db.query(
        "insert into files(id,user_id,mime,name,size,digest) values($1,$2,'text/plain','proof.txt',$3,$4)",
        [object, owner, bytes.length, digest(bytes)],
      );
      await db.query(
        "insert into money_payments(id,user_id,kind,ref,amount,points,status,accepted,expires_at) values($1,$2,'credits','fixture',1200,12,'paid',$3,now())",
        [payment, owner, receipt],
      );
      await db.query(
        "insert into money_attempts(id,payment_id,outcome,status) values($1,$2,'success','success')",
        [attempt, payment],
      );
      await db.query(
        "insert into money_receipts(id,attempt_id,payment_id,amount,currency,paid_at,decision) values($1,$2,$3,1200,'USD',now(),'accepted')",
        [receipt, attempt, payment],
      );
      await db.query(
        "insert into money_batches(id,user_id,source,issued,available) values($1,$2,'credits',12,12)",
        [payment, owner],
      );
      await db.query(
        "insert into money_moves(batch_id,user_id,reference,action,from_bucket,to_bucket,points,balance_after) values($1,$2,$1,'top-up','issued','available',12,12)",
        [payment, owner],
      );
    } finally {
      await db.close();
    }
    const rel = join("objects", object.slice(0, 2), object);
    fs.mkdirSync(path.dirname(join(root, rel)), { ...dirOpts, recursive: true });
    write(join(root, rel), bytes);
    fs.mkdirSync(join(root, "gateway"), dirOpts);
    const merchant = new DatabaseSync(join(root, "gateway", "payments.sqlite"));
    try {
      merchant.exec(
        "create table transfers(id text primary key,attempt text,kind text,receipt text,payload text)",
      );
      merchant.prepare("insert into transfers(id,attempt,kind,payload) values(?,?,'charge',?)").run(
        receipt,
        attempt,
        JSON.stringify({
          kind: "charge",
          status: "success",
          amount: 1200,
          currency: "USD",
          id: receipt,
          attempt,
        }),
      );
    } finally {
      merchant.close();
    }
    await exercise(root, "seed");
    const lock = join(root, "embedded.pid");
    write(lock, String(process.pid));
    assert.throws(() => backup(root), /lock exists/);
    assert.equal(fs.readFileSync(lock, "utf8"), String(process.pid));
    fs.unlinkSync(lock);
    const baseline = inventory(root);
    const snapshot = backup(root);
    assert.throws(() => verify(root, "../unsafe"), /valid backup/);
    const { image } = verify(root, snapshot.id);
    assert.throws(() => clone(root, image, baseline), { code: "EEXIST" });
    const result = await restore(root, snapshot.id);
    assert.equal(result.receipts, 2);
    assert.equal(result.transfers, 3);
    assert.ok(result.objects >= 4);
    assert.equal(result.users, 3);
    assert.equal(result.orders, 1);
    assert.equal(result.refunds, 1);
    const copy = join(vault(root), "restore-" + result.copyId);
    assert.ok(has(join(copy, "verified.json")));
    const reopened = await PGlite.create(join(copy, "pg-lite"));
    try {
      for (const table of ["sessions","pp_staff_sessions"])
        assert.equal((await reopened.query("select count(*)::int as n from " + table)).rows[0].n, 0);
      assert.equal(
        (await reopened.query("select available from money_batches where id=$1", [payment])).rows[0]
          .available,
        12,
      );
    } finally {
      await reopened.close();
    }
    await exercise(copy, "replay");
    compare(inventory(root), baseline);
    fs.appendFileSync(join(image, rel), "deliberate damage");
    assert.throws(() => verify(root, snapshot.id), /integrity/);
    compare(inventory(root), baseline);
    console.log(
      "PASS • offline drill • synthetic user + object + 12 credits + merchant receipt restored • lock respected • overwrite, traversal and tampering rejected • source unchanged",
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

async function main() {
  const [op = "drill", id] = process.argv.slice(2);
  guard(has("scripts/system/core.sql"), "Run inside web/.");
  guard(!process.env.PP_MODE || process.env.PP_MODE === "local", "Only local rehearsals are supported.");
  if (op === "drill") return drill();
  if (op === "fixture" && process.channel) return fixture();
  guard(
    !process.env.PP_S3_BUCKET && process.env.PP_ENGINE !== "native",
    "Use the native database / object store recovery procedure.",
  );
  const root = path.resolve(".local-system");
  if (op === "backup") console.log("Snapshot complete", backup(root));
  else if (op === "verify") {
    const snapshot = verify(root, id);
    console.log("Integrity verified", { id, at: snapshot.at, files: snapshot.files.length });
  } else if (op === "restore") console.log("Verified offline copy • no activation", await restore(root, id));
  else throw Error("Use drill, backup, verify ID or restore ID.");
}
main().catch((err) => {
  // Error bodies from storage engines can contain database details; do not log them.
  console.error(
    "Recovery stopped.",
    err.constructor === Error && !err.code ? err.message : err.code || err.name,
  );
  process.exitCode = 1;
});
