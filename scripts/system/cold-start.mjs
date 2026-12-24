// A cold API import must never depend on a DB export before it is initialized.
// The isolated Next process has no worker, so a JSON 503 is the expected reply.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";

async function check() {
  const socket = createServer().listen(0,"127.0.0.1");
  await once(socket, "listening");
  const {port} = socket.address();
  await new Promise(resolve=>socket.close(resolve));
  const base = "http://127.0.0.1:"+port;
  const dir = mkdtempSync(join(tmpdir(), "pp-cold-"));
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    env: { PATH:process.env.PATH, HOME:dir, PP_DATA_DIR:dir, NEXT_TELEMETRY_DISABLED:"1", PP_MODE:"local",
      PP_BUILD:"system", PP_TEST:"1", PP_DATABASE_URL:"postgresql://disabled@127.0.0.1:1/disabled" },
    stdio:"ignore",
  });
  const closed = once(server,"close");
  try {
    for (let i=0;i<100;i++) {
      assert.equal(server.exitCode, null, "Cold Next instance exited");
      const res=await fetch(base+"/api/system/", {method:"POST",headers:{"Content-Type":"application/json",Origin:base},
        body:'{"op":"public.health"}',signal:AbortSignal.timeout(4500)}).catch(err=>{
          if (err.cause?.code!=="ECONNREFUSED") throw err;
        });
      if (!res) { await wait(80); continue; }
      assert.equal(res.status,503,"Cold API without worker must report unavailable");
      assert.deepEqual(await res.json(),{ok:false,error:"Service is recovering. Please try again."});
      return;
    }
    assert.fail("Cold server did not start");
  } finally {
    if(server.exitCode===null) server.kill("SIGTERM");
    const limit=setTimeout(()=>server.kill("SIGKILL"),5000);
    try { await closed; }
    finally { clearTimeout(limit); rmSync(dir,{recursive:true,force:true}); }
  }
}
for (let i=0;i<5;i++) await check();
console.log("PASS five independent cold starts, no worker, JSON 503");
