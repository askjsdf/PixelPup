// Development only. Bind loopback on an ephemeral port, authenticate BEFORE passing any PG frames.
// Each launch gets an unguessable temporary connection identity. Never expose the listener on LAN.
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketHandler, PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { randomBytes } from "node:crypto";
import net from "node:net";
import fs from "node:fs";
import path from "node:path";
export async function openEmbedded(root, migrations, testing) {
  const lock = path.join(root, "embedded.pid");
  if (fs.existsSync(lock)) {
    const pid = Number(fs.readFileSync(lock, "utf8"));
    try {
      process.kill(pid, 0);
      throw Error("An existing local system owns this database");
    } catch (e) {
      if (e.code !== "ESRCH") throw e;
    }
    fs.unlinkSync(lock);
  }
  fs.writeFileSync(lock, String(process.pid), { flag: "wx" });
  const unlock = () => {
    if (fs.existsSync(lock) && fs.readFileSync(lock, "utf8") === String(process.pid)) fs.unlinkSync(lock);
  };
  process.on("exit", unlock);
  const db = await PGlite.create(testing ? "memory://" : path.join(root, "pg-lite"));
  for (const m of migrations) await db.exec(fs.readFileSync(m, "utf8"));
  // Reuse the installed socket adapter's single-transaction queue without opening its unauthenticated listener.
  const queue = new PGLiteSocketServer({ db }).queryQueue;
  if (!queue?.enqueue) throw Error("Incompatible embedded driver");
  const clientKey = randomBytes(24).toString("hex");
  const clients = new Set();
  const server = net.createServer((socket) => {
    clients.add(socket);
    socket.on("close", () => clients.delete(socket));
    socket.on("error", () => socket.destroy());
    socket.setTimeout(3500, () => socket.destroy());
    let buf = Buffer.alloc(0);
    async function verify(chunk) {
      buf = Buffer.concat([buf, chunk]);
      if (buf.length < 4) return;
      const size = buf.readUInt32BE(0);
      if (size < 8 || size > 8192 || buf.length > 8192) return socket.destroy();
      if (buf.length < size) return;
      const fields = buf.subarray(8, size).toString().split("\0");
      if (buf.readUInt32BE(4) !== 196608 || fields[0] !== "user" || fields[1] !== clientKey)
        return socket.destroy();
      socket.pause();
      socket.off("data", verify);
      socket.setTimeout(0);
      socket.unshift(buf);
      const handler = new PGLiteSocketHandler({ queryQueue: queue, idleTimeout: 120000 });
      try {
        await handler.attach(socket);
        socket.resume();
      } catch {
        socket.destroy();
      }
    }
    socket.on("data", verify);
  });
  await new Promise((ok, fail) => server.once("error", fail).listen(0, "127.0.0.1", ok));
  process.env.PP_DATABASE_URL =
    "postgresql://" + clientKey + "@127.0.0.1:" + server.address().port + "/postgres";
  console.log("PixelPup • local PGlite • " + migrations.length + " migrations");
  return async () => {
    server.close();
    for (const s of clients) s.destroy();
    await db.close();
    unlock();
  };
}
