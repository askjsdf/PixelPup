// This process operates an independent local merchant sandbox. No PG client or browser ingress.
import { createServer } from "node:http";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, lstatSync, writeFileSync, renameSync, unlinkSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { sandboxFile, type GatewayEvent, type PayResult } from "../../src/server/system/moneyProvider";

const socket = sandboxFile();
const token = randomBytes(32).toString("hex");
process.umask(0o077);
const directory = dirname(socket);
mkdirSync(directory, { recursive: true, mode: 0o700 });
const attrs = lstatSync(directory);
if (!attrs.isDirectory() || attrs.uid !== process.getuid?.() || (attrs.mode & 0o077) !== 0)
  throw Error("Unsafe simulator directory");
const store = resolve(process.env.PP_DATA_DIR || ".local-system", "gateway");
mkdirSync(store, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(resolve(store, "payments.sqlite"));
db.exec(`
 PRAGMA journal_mode=WAL;
 PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS transfers(id text primary key, attempt text, kind text, receipt text, payload text);
 CREATE INDEX IF NOT EXISTS attempts ON transfers(attempt);
 CREATE TABLE IF NOT EXISTS events(id text primary key,payload text, delivered integer);
 CREATE TABLE IF NOT EXISTS reports(id text primary key,payload text);
`);
const code = () => randomUUID();
const query = (sql: string, ...args: string[]): GatewayEvent[] =>
  db
    .prepare(sql)
    .all(...args)
    .map((row) => JSON.parse(String(row.payload)));
function post(event: GatewayEvent) {
  db.prepare("INSERT OR IGNORE INTO events(id,payload) VALUES(?,?)").run(
    event.eventId,
    JSON.stringify(event),
  );
}
function record(event: GatewayEvent, drop = false) {
  db.prepare(
    "INSERT INTO transfers(id,attempt,kind,receipt,payload) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",
  ).run(event.id, event.attempt, event.kind, event.receipt || null, JSON.stringify(event));
  if (!drop && event.status !== "pending") post(event);
  return event;
}
function requireValue(condition: unknown): asserts condition {
  if (!condition) throw Error("Invalid operation");
}
function handle(input: Record<string, string>) {
  const { op, attempt, result, receipt, fault, day, variant } = input;
  if (op === "ping") return { ready: true };
  if (op === "next")
    return query(
      "SELECT payload FROM events WHERE delivered IS NULL AND coalesce(json_extract(payload,'$.deliverAfter'),0)<=unixepoch() ORDER BY rowid LIMIT 100",
    );
  if (op === "ack") {
    db.prepare("UPDATE events SET delivered=unixepoch() WHERE id=?").run(input.id);
    return true;
  }
  if (op === "statement") {
    requireValue(/^\d{4}-\d{2}-\d{2}$/.test(day));
    const rows = query(
      "SELECT payload FROM transfers WHERE json_extract(payload,'$.status')='success' AND substr(json_extract(payload,'$.timestamp'),1,10)=? ORDER BY id",
      day,
    );
    const eligible = rows.filter((e) => e.currency === "USD");
    const fee = eligible.filter((e) => e.kind === "charge").length * 150;
    const paid = eligible.reduce((v, e) => v + (e.kind === "charge" ? e.amount : -e.amount), 0) - fee;
    if (variant === "missing") rows.pop();
    const data = { day, rows, fee, paid: paid - (variant === "short" ? 95 : 0) };
    const id =
      day +
      "-" +
      variant +
      "-" +
      createHash("sha256").update(JSON.stringify(data)).digest("hex").slice(0, 18);
    const report = { id, ...data };
    db.prepare("INSERT OR IGNORE INTO reports VALUES(?,?)").run(id, JSON.stringify(report));
    return report;
  }
  requireValue(typeof attempt === "string" && attempt.length > 0);
  const existing = query("SELECT payload FROM transfers WHERE attempt=? ORDER BY rowid", attempt),
    first = existing[0];
  if (op === "lookup") return existing;
  if (op === "fault") {
    requireValue(first);
    if (fault === "duplicate") {
      requireValue(first.kind === "charge" && first.status === "success");
      return record({ ...first, eventId: code(), id: code() });
    }
    if (fault === "replay" || fault === "stale") {
      requireValue(first.status !== "pending" || fault === "replay");
      const event = {
        ...first,
        eventId: code(),
        status: fault === "stale" ? ("decline" as const) : first.status,
      };
      post(event);
      return event;
    }
    if (fault === "resolve" || fault === "fail") {
      if (first.status !== "pending") return first;
      return record({
        ...first,
        eventId: code(),
        status: fault === "resolve" ? "success" : "decline",
        timestamp: new Date().toISOString(),
      });
    }
    throw Error("Unknown simulation");
  }
  requireValue(op === "charge" || op === "refund" || op === "chargeback");
  const amount = Number(input.amount);
  requireValue(
    Number.isSafeInteger(amount) &&
      amount > 0 &&
      ["success", "pending", "decline", "cancel"].includes(result),
  );
  if (first) return first;
  let currency = fault === "wrongCurrency" ? "EUR" : "USD";
  if (op === "refund" || op === "chargeback") {
    const charge = query("SELECT payload FROM transfers WHERE id=?", receipt)[0];
    const previous = query("SELECT payload FROM transfers WHERE receipt=?", receipt).filter((e) =>
      ["pending", "success"].includes(e.status),
    );
    requireValue(
      charge?.kind === "charge" &&
        charge.status === "success" &&
        previous.reduce((a, b) => a + b.amount, 0) + amount <= charge.amount,
    );
    currency = charge.currency;
  }
  const event: GatewayEvent = {
    eventId: code(),
    kind: op,
    merchant: "pixelpup-local",
    env: "sandbox",
    attempt,
    id: code(),
    receipt,
    amount: amount + (fault === "wrongAmount" ? 1 : 0),
    currency,
    status: result as PayResult,
    timestamp: new Date(Date.now() + (fault === "late" ? 3600000 : 0)).toISOString(),
  };
  if (fault === "delay") {
    record(event, true);
    post(Object.assign({}, event, { deliverAfter: Math.ceil(Date.now() / 1000) + 8 }));
    return event;
  }
  return record(event, fault === "drop");
}
const server = createServer((req, res) => {
  if (req.method !== "POST" || req.url !== "/" || req.headers.authorization !== "Bearer " + token) {
    res.writeHead(403);
    res.end("{}");
    return;
  }
  let body = "";
  req.on("data", (chunk) => {
    body += chunk;
    if (body.length > 8192) req.destroy();
  });
  req.on("end", () => {
    try {
      db.exec("BEGIN IMMEDIATE");
      const answer = handle(JSON.parse(body));
      db.exec("COMMIT");
      res.end(JSON.stringify(answer));
    } catch {
      try {
        db.exec("ROLLBACK");
      } catch {}
      res.writeHead(400);
      res.end("{}");
    }
  });
});
server.listen(0, "127.0.0.1", () => {
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Missing gateway address");
  writeFileSync(socket + ".new", JSON.stringify({ port: address.port, token }), { mode: 0o600 });
  renameSync(socket + ".new", socket);
  console.log("PixelPup payment simulator ready");
});
for (const sig of ["SIGINT", "SIGTERM"])
  process.once(sig, () =>
    server.close(() => {
      db.close();
      try {
        unlinkSync(socket);
      } catch {}
      process.exit(0);
    }),
  );
