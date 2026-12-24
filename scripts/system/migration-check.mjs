// Run from web: node scripts/system/migration-check.mjs [--native | --embedded]
// Intentionally no DSN argument. Never migrate an externally supplied database.
import assert from "node:assert/strict";
import { execFileSync, spawnSync, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { openEmbedded } from "./embedded.mjs";
import { application, seedLegacy, verifyLegacy } from "./migration-fixture.mjs";

const web = fileURLToPath(new URL("../../", import.meta.url));
const baseline = "cd8873abc1573b1109087330e1b74712bee40d81";
const files = ["core", "money", "creative", "commerce"].map((name) => "scripts/system/" + name + ".sql");
const mode = process.argv[2] ?? "--auto";
const storageMode = process.argv[3];
const storageBinary = process.env.PP_LAB_RUSTFS;
assert.ok(!storageMode || ["http-fixture", "rustfs"].includes(storageMode), "Unknown storage test");
assert.ok(process.argv.length <= 4 && ["--native", "--embedded", "--auto"].includes(mode), "Use --native or --embedded");
process.chdir(web);
process.umask(0o077);
const root = mkdtempSync("/tmp/pp-migration-");
const env = { PATH: process.env.PATH, HOME: root, TMPDIR: root, LC_ALL: "C" };
const run = (command, args, options = {}) => execFileSync(command, args, { env, stdio: ["pipe", "pipe", "pipe"], ...options });
const hash = (content) => createHash("sha256").update(content).digest("hex");
const nativeReady = () => ["initdb", "pg_ctl", "postgres"].every((cmd) =>
  spawnSync(cmd, ["--version"], { env, stdio: "ignore" }).status === 0);
const data = join(root, "cluster");

function startNative() {
  run("initdb", ["-D", data, "-U", "pp_migration", "--auth-local=trust", "--auth-host=reject", "-E", "UTF8", "--locale=C"]);
  const options = "-p 54977 -k " + root + " -c listen_addresses='' -c unix_socket_permissions=0700 -c timezone=UTC";
  run("pg_ctl", ["-D", data, "-l", join(root, "server.log"), "-o", options, "-w", "start"]);
  process.env.PP_DATABASE_URL = "postgresql://pp_migration@localhost:54977/postgres?host=" + encodeURIComponent(root);
}

function previousRelease() {
  const legacy = join(root, "legacy");
  mkdirSync(legacy);
  assert.equal(run("git", ["rev-parse", "--verify", "pixelpup-s1-baseline^{commit}"]).toString().trim(), baseline);
  const input = run("git", ["archive", baseline, "src/server/system", ...files], { maxBuffer: 8 * 1024 * 1024 });
  run("tar", ["-xf", "-", "-C", legacy], { input });
  symlinkSync(join(web, "node_modules"), join(legacy, "node_modules"), "dir");
  return legacy;
}

async function migrate(client, directory, schema, injectFailure = false) {
  assert.ok(["fresh", "public"].includes(schema));
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL search_path TO " + schema);
    await client.query("SET LOCAL client_min_messages=warning; SELECT pg_advisory_xact_lock(721410)");
    for (const file of files) await client.query(readFileSync(join(directory, file), "utf8"));
    if (injectFailure) {
      await client.query("create table pp_incomplete_migration (id int)");
      await client.query("update pp_box_orders set stage='cancelled'; update files set deleted=true");
      await client.query("select 1/0");
    }
    const commit = await client.query("COMMIT");
    assert.equal(commit.command, "COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function structure(client, schema) {
  const cols = (await client.query(
    "select table_name,column_name,data_type,is_nullable,column_default from information_schema.columns " +
    "where table_schema=$1 order by table_name,ordinal_position", [schema],
  )).rows;
  const indexes = (await client.query(
    "select tablename,indexname,indexdef from pg_indexes where schemaname=$1 order by tablename,indexname", [schema],
  )).rows;
  const tables = new Set(cols.map((r) => r.table_name));
  for (const name of ["users", "money_batches", "creative_skills", "pp_box_signatures"]) assert.ok(tables.has(name));
  return { tables: tables.size, indexes: indexes.length, digest: hash(JSON.stringify([cols, indexes])) };
}

async function snapshot(client, schema) {
  assert.ok(["fresh", "public"].includes(schema));
  const records = {};
  for (const table of ["money_controls", "creative_skills", "creative_versions", "users", "pets", "assets", "files",
    "money_batches", "money_moves", "money_holds", "money_payments", "pp_box_orders", "pp_box_signatures", "pp_box_quotes"]) {
    const { rows } = await client.query("select to_jsonb(t)::text as value from " + schema + "." + table + " t order by 1");
    records[table] = hash(JSON.stringify(rows));
  }
  return records;
}

async function drill(client, legacy) {
  const version = (await client.query("show server_version")).rows[0].server_version;
  console.log("Database", version, "• baseline", baseline.slice(0, 8), "• current working tree based on",
    run("git", ["rev-parse", "--short", "HEAD"]).toString().trim());
  const sqlIds = (dir) => files.map((file) => hash(readFileSync(join(dir, file))).slice(0, 12));
  console.log("SQL core → money → creative → commerce", sqlIds(legacy).join("/"), "→", sqlIds(web).join("/"));
  await client.query("create schema fresh");
  await migrate(client, web, "fresh");
  const fresh = await structure(client, "fresh");
  const seeds = await snapshot(client, "fresh");
  await migrate(client, web, "fresh");
  assert.deepEqual(await structure(client, "fresh"), fresh);
  assert.deepEqual(await snapshot(client, "fresh"), seeds);
  console.log("PASS empty initialization and clean repeat", fresh.tables, "tables", fresh.indexes, "indexes");

  await migrate(client, legacy, "public");
  const old = application(legacy), current = application(web);
  assert.notEqual(old.commerce, current.commerce);
  try {
    const sample = await seedLegacy(old);
    await verifyLegacy(old, sample);
    const before = await snapshot(client, "public");
    await migrate(client, web, "public");
    const migrated = await structure(client, "public");
    assert.equal(migrated.tables, fresh.tables);
    assert.equal(migrated.indexes, fresh.indexes);
    await migrate(client, web, "public");
    assert.deepEqual(await structure(client, "public"), migrated);
    assert.deepEqual(await snapshot(client, "public"), before);
    await verifyLegacy(current, sample);
    console.log("PASS baseline → current twice, pending signed Core, source + print master, 8 available and 4 reserved");

    await assert.rejects(migrate(client, web, "public", true), { code: "22012" });
    assert.deepEqual(await structure(client, "public"), migrated);
    assert.deepEqual(await snapshot(client, "public"), before);
    await verifyLegacy(old, sample, true);
    await verifyLegacy(current, sample);
    console.log("PASS injected SQL failure rolled back DDL + data, old sign-in and both versions read order, wallet and files");
  } finally {
    await old.db.pool.end();
    if (old.db.pool !== current.db.pool) await current.db.pool.end();
  }
}

// The object exercise starts with a second empty disposable installation.
// Never expose the legacy test DB or its local-disk files through an object endpoint.
async function withStore(client, storageMode) {
  await migrate(client, web, "public");
  const { openStorage } = await import("./storage-lab/index.mjs");
  const { snapshot: saveObjects, restore } = await import("./storage-lab/snapshot.mjs");
  const startStore = () => openStorage({mode:storageMode, binary:storageBinary});
  const store = await startStore();
  const folder = join(root,"snapshot");
  let backup;
  try {
    assert.equal(store.mode,storageMode,"Requested server unavailable. No silent fallback.");
    assert.match(store.endpoint,/^https:\/\/127\.0\.0\.1:[1-9]\d{3,4}$/);
    console.log("Storage service",store.mode);
    const child = spawn(process.execPath, ["--import","tsx","--test","scripts/system/creative-flow.test.ts"], {
      cwd:web, stdio:"inherit", env:{...env, NODE_ENV:"test", PP_MODE:"local",PP_TEST:"1",PP_OBJECT_DRILL:"1",NODE_EXTRA_CA_CERTS:store.caFile,
        PP_DATA_DIR:root,PP_DATABASE_URL:process.env.PP_DATABASE_URL,
        PP_S3_BUCKET:store.Bucket, PP_S3_ENDPOINT:store.endpoint, PP_S3_REGION:store.region,
        PP_S3_KEY:store.credentials.accessKeyId, PP_S3_SECRET:store.credentials.secretAccessKey}
    });
    const code=await new Promise((resolve,reject)=>child.once("error",reject).once("close",resolve));
    assert.equal(code,0,"Creative storage flow failed");
    assert.ok(!existsSync(join(root,"objects")), "Unexpected fallback to local object files");
    console.log("PASS isolated photo, recharge, reserve, delivery, anonymous refusal, rollback and re-login");
    backup = await saveObjects(store,folder);
    const {objects} = JSON.parse(readFileSync(join(folder,"manifest.json"),"utf8"));
    const records = (await client.query("select id, size, digest from files where not deleted")).rows;
    assert.equal(records.length,objects.length,"Objects differ from database inventory");
    const inventory = new Map(objects.map(o=>[o.key,o]));
    for(const row of records) {
      const file = inventory.get(row.id);
      assert(file && file.digest===row.digest && file.size===Number(row.size),"Blob inventory mismatch");
    }
  } finally {await store.close();}
  const recovered = await startStore();
  try {
    assert.equal(recovered.mode,storageMode);
    assert.equal(await restore(recovered,folder,backup.digest),backup.count);
    console.log("PASS",backup.count,"files matched DB, source stopped, restored to independent empty bucket");
  } finally {await recovered.close();}
}

let closeEmbedded;
try {
  const legacy = previousRelease();
  for (const name of Object.keys(process.env))
    if (/^(PG|PP_|PIXELPUP_|DEEPSEEK_|CAPTAIN_)/.test(name)) delete process.env[name];
  Object.assign(process.env, env, { PP_MODE: "local", PP_TEST: "1", PP_DATA_DIR: root, NODE_ENV: "test" });
  writeFileSync(join(root, "runtime.key"), randomBytes(32).toString("hex"), { flag: "wx", mode: 0o600 });
  let native = mode === "--native" || (mode === "--auto" && nativeReady());
  if (native) {
    try {
      startNative();
      console.log("Native PostgreSQL • private Unix socket");
    } catch (error) {
      const reason = error.stderr?.toString() ?? error.message;
      if (mode === "--native" || !reason.includes("shmget") || !reason.includes("Operation not permitted"))
        throw new Error("Native PostgreSQL failed to start: " + reason.trim());
      console.warn("Native PostgreSQL unavailable: initdb could not allocate shared memory (shmget).");
      native = false;
    }
  }
  if (!native) {
    console.log("PGlite • memory only (not native validation)");
    closeEmbedded = await openEmbedded(root, [], true);
  }
  const client = new Client({ connectionString: process.env.PP_DATABASE_URL });
  await client.connect();
  try {
    if (native) {
      const config = (await client.query("show data_directory")).rows[0].data_directory;
      assert.equal(realpathSync(config), realpathSync(data));
      assert.equal((await client.query("show listen_addresses")).rows[0].listen_addresses, "");
    }
    if(storageMode) await withStore(client, storageMode);
    else await drill(client, legacy);
  } finally {
    await client.end();
  }
} finally {
  if (closeEmbedded) await closeEmbedded();
  if (existsSync(join(data, "postmaster.pid"))) run("pg_ctl", ["-D", data, "-m", "fast", "-w", "stop"]);
  rmSync(root, { recursive: true, force: true });
}
