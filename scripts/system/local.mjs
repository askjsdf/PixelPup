import fs from "node:fs";
import path from "node:path";
import { spawnSync, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";

if (!fs.existsSync("scripts/system/core.sql")) throw new Error("Run inside web/");
if (process.env.PP_MODE && process.env.PP_MODE !== "local")
  throw new Error("Local launcher cannot run on a live deployment");
const env = process.env;
env.PP_MODE = "local";
const cmd = process.argv[2] || "start";
const rehearsal = cmd === "rehearse" || cmd === "smoke";
const testing = rehearsal || ["test", "exec"].includes(cmd);
// Keep system rehearsals independent from the legacy .env.local on this machine.
env.CAPTAIN_AI = "0";
env.DEEPSEEK_API_KEY = "";
for (const k of [
  "PIXELPUP_IMAGE_ENABLED",
  "PIXELPUP_IMAGE_KEY",
  "PIXELPUP_IMAGE_MODEL",
  "PIXELPUP_IMAGE_ACCOUNTS",
  "PP_S3_BUCKET",
  "PP_S3_ENDPOINT",
  "PP_S3_KEY",
  "PP_S3_SECRET",
  "PP_S3_REGION",
]) {
  if (testing || env.PP_EXTERNAL_SERVICES !== "explicit") env[k] = "";
  else env[k] ??= "";
}
if (process.env.PIXELPUP_COMPANION === "1" || process.env.PIXELPUP_EXPORT === "1")
  throw Error("Select only one build mode");
if (!testing) {
  env.PP_TEST = "0";
  env.PP_CHECK_ID = "";
}
const testKey = testing ? randomBytes(5).toString("hex") : "";
const base = path.resolve(".local-system");
process.umask(0o077);
const root = testing ? path.join(base, "runs", testKey) : base;
const pgDir = path.join(base, "pg");
const socket = "/tmp/pp-" + createHash("sha256").update(base).digest("hex").slice(0, 12);
for (const dir of [base, root, socket]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { mode: 0o700, recursive: true });
  const st = fs.lstatSync(dir);
  if (!st.isDirectory() || st.uid !== process.getuid() || st.mode & 0o077)
    throw Error("Private runtime directory required: " + dir);
}
const port = 54973,
  db = testing ? "pp_test_" + testKey : "pixelpup";
Object.assign(env, {
  PP_DATA_DIR: root,
  PGHOST: socket,
  PGPORT: String(port),
  PGUSER: "pp_local",
  PGDATABASE: db,
  PP_DATABASE_URL:
    "postgresql://pp_local@localhost:" + port + "/" + db + "?host=" + encodeURIComponent(socket),
  NEXT_TELEMETRY_DISABLED: "1",
  PP_BUILD: "system",
});
if (testing) {
  env.PP_TEST = "1";
  for (const k of Object.keys(env))
    if (k.startsWith("PIXELPUP_IMAGE_") || k.startsWith("PP_S3_")) env[k] = "";
}
function run(file, args, opts = {}) {
  const r = spawnSync(file, args, { stdio: "inherit", ...opts });
  if (r.error || r.status !== 0) throw r.error || new Error(file + " exited " + r.status);
  return r;
}
function pgReady() {
  return spawnSync("pg_isready", ["-q", "-d", "postgres"]).status === 0;
}
const embedded = env.PP_ENGINE !== "native";
let closeDb = async () => {};
async function database() {
  const egg = path.join(root, "runtime.key");
  if (!fs.existsSync(egg))
    fs.writeFileSync(egg, randomBytes(32).toString("hex"), { flag: "wx", mode: 0o600 });
  const keyFile = path.join(root, "staff.key");
  if (!fs.existsSync(keyFile))
    fs.writeFileSync(keyFile, randomBytes(12).toString("hex"), { flag: "wx", mode: 0o600 });
  const scripts = ["core", "money", "creative", "commerce"]
    .map((n) => "scripts/system/" + n + ".sql")
    .filter((f) => fs.existsSync(f));
  if (embedded) {
    closeDb = await (await import("./embedded.mjs")).openEmbedded(root, scripts, testing);
    return;
  }
  if (!fs.existsSync(path.join(pgDir, "PG_VERSION")))
    run("initdb", [
      "-D",
      pgDir,
      "-U",
      "pp_local",
      "--auth-local=trust",
      "--auth-host=reject",
      "--encoding=UTF8",
      "--locale=C",
      "--no-instructions",
    ]);
  if (!pgReady()) {
    const opts =
      "-c listen_addresses='' -p " +
      port +
      " -k " +
      socket +
      " -c unix_socket_permissions=0700 -c timezone=UTC";
    run("pg_ctl", ["-D", pgDir, "-l", path.join(base, "postgres.log"), "-o", opts, "-w", "start"]);
  }
  const found = run(
    "psql",
    ["-XAt", "-d", "postgres", "-c", "select 1 from pg_database where datname='" + db + "'"],
    { stdio: "pipe" },
  )
    .stdout.toString()
    .trim();
  if (!found) run("createdb", [db]);
  run("psql", [
    "-Xq",
    "-v",
    "ON_ERROR_STOP=1",
    "-1",
    "-c",
    "SET client_min_messages=warning; SELECT pg_advisory_xact_lock(721410);",
    ...scripts.flatMap((f) => ["-f", f]),
  ]);
  console.log("PixelPup •", db, scripts.length, "migrations loaded");
}
function childRun(args) {
  return new Promise((resolve, reject) => {
    const c = spawn(node, ["--import", "tsx", ...args], { stdio: "inherit" });
    c.on("error", reject);
    c.on("exit", (code) => {
      process.exitCode = code ?? 1;
      resolve();
    });
  });
}
const children = new Set();
const node = process.execPath;
function supervise(args) {
  const child = spawn(node, args, {
    stdio: "inherit",
    env: args.some((a) => a.includes("money-gateway"))
      ? { PATH: env.PATH, PP_MODE: "local", PP_DATA_DIR: root }
      : env,
  });
  children.add(child);
  child.on("exit", (code) => {
    children.delete(child);
    if (stopping && !children.size) void closeDb();
    if (!stopping) {
      console.error("Process exited", args[1], code);
      shutdown(code || 1);
    }
  });
  return child;
}
let stopping = false;
function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const p of children) p.kill("SIGTERM");
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => shutdown());
if (cmd === "test") {
  for (const test of fs
    .readdirSync("scripts/system")
    .filter((f) => f.endsWith(".test.ts"))
    .sort()) {
    console.log("Running", test);
    run(node, ["scripts/system/local.mjs", "exec", "scripts/system/" + test]);
  }
  fs.rmSync(root, { recursive: true, force: true });
} else if (cmd === "stop-db") run("pg_ctl", ["-D", pgDir, "-m", "fast", "stop"]);
else if (cmd === "build") run(node, ["node_modules/next/dist/bin/next", "build"]);
else {
  await database();
  if (testing && !rehearsal) {
    try {
      const args = process.argv.slice(3);
      if (cmd === "exec" && !args.length) throw Error("test script required");
      await childRun(args);
    } finally {
      await closeDb();
      if (!embedded && /^pp_test_[a-f0-9]{10}$/.test(db)) run("dropdb", ["--force", db]);
      fs.rmSync(root, { recursive: true, force: true });
    }
  } else if (cmd === "start" || cmd === "dev" || rehearsal) {
    if (rehearsal) {
      const close = closeDb;
      closeDb = async () => {
        await close();
        if (!embedded) run("dropdb", ["--force", db]);
        fs.rmSync(root, { recursive: true, force: true });
      };
      env.PP_PORT = "3021";
      env.PP_CHECK_ID = testKey;
    }
    for (const role of ["money-gateway", "worker"])
      supervise(["--import", "tsx", "scripts/system/" + role + ".ts"]);
    supervise([
      "node_modules/next/dist/bin/next",
      rehearsal ? "start" : cmd,
      "--hostname",
      "127.0.0.1",
      "--port",
      env.PP_PORT || "3020",
    ]);
    if (cmd === "smoke") {
      try {
        await childRun(["scripts/system/next-smoke.mjs"]);
      } finally {
        shutdown(process.exitCode || 0);
      }
    }
  } else if (cmd === "run") {
    try {
      await childRun(process.argv.slice(3));
    } finally {
      await closeDb();
    }
  } else {
    await closeDb();
    if (cmd !== "setup") throw Error("Unknown local command");
  }
}
