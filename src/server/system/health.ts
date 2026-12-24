import path from "node:path";
import fs from "node:fs/promises";
import { id, root, tx, RequestError } from "./db";

// The bundled database module may still be initializing when Next first loads
// an API route. Resolve its data directory only when a request actually runs.
const heartbeatPath = () => path.join(root, "worker.heartbeat");
export async function beat() {
  const file = heartbeatPath();
  const temp = file + "." + process.pid;
  await fs.writeFile(temp, JSON.stringify({ instance: process.env.PP_INSTANCE, pid: process.pid, time: Date.now() }), {mode:0o600});
  await fs.rename(temp, file);
}
export async function health() {
  // No object keys, process ids or credentials are returned by the public API.
  const folder = path.join(root, "objects");
  const probe = path.join(folder, "." + id());
  try {
    const worker = JSON.parse(await fs.readFile(heartbeatPath(), "utf8"));
    if (!process.env.PP_INSTANCE || worker.instance !== process.env.PP_INSTANCE ||
        !(Date.now() - worker.time >= 0 && Date.now() - worker.time < 12000)) throw Error();
    process.kill(worker.pid, 0);
    await tx(db => db.query("select 1 from users limit 1"));
    await fs.mkdir(folder, { recursive:true, mode:0o700 });
    await fs.writeFile(probe, "ready", { flag:"wx", mode:0o600 });
    try {
      if(await fs.readFile(probe,"utf8") !== "ready") throw Error();
    } finally { await fs.unlink(probe); }
    return { database:true, storage:true, worker:true };
  } catch { throw new RequestError("Service is recovering. Please try again.",503); }
}
