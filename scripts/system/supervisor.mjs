import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";

// A private file handshake works even on systems without Unix-domain socket permissions.
export async function stop(control) {
  const state = JSON.parse(fs.readFileSync(control, "utf8"));
  if (!Number.isSafeInteger(state.pid) || state.pid < 2) throw Error("Invalid process");
  // A separate terminal may be denied process inspection. Authority stays
  // with the private directory and the running supervisor verifies its nonce.
  try { process.kill(state.pid,0); } catch(e) { if(e.code !== "EPERM") throw e; }
  fs.writeFileSync(control+".request", state.instance, { mode:0o600 });
  for (let n=0; n<120; n++) {
    await wait(100);
    if (!fs.existsSync(control)) { console.log("Rehearsal stopped"); return; }
  }
  throw Error("Shutdown timed out");
}

export async function start({root, env, control, args, closeDb}) {
  const active = new Map(), attempts = new Map(), timers = new Set();
  let stopping = false, closed = false, monitor, watchdog;
  const beat = path.join(root, "worker.heartbeat");
  const alerts = path.join(root, "alerts.ndjson");
  const alert = (role, event, count = 0) => {
    const message = JSON.stringify({ time:new Date().toISOString(), role, event, count });
    console.error(message);
    try { fs.appendFileSync(alerts, message+"\n", {mode:0o600}); } catch { console.error("Alert file unavailable"); }
  };
  async function finish() {
    if (active.size || closed) return;
    closed = true;
    try { await closeDb(); } catch { alert("system","close-failed"); process.exitCode = 1; }
    if (control) {
      fs.rmSync(control+".request",{force:true});
      fs.rmSync(control,{force:true});
    }
  }
  function shutdown(code = 0) {
    if (stopping) return;
    stopping = true;
    process.exitCode = code;
    clearInterval(monitor);
    clearInterval(watchdog);
    for(const timer of timers) clearTimeout(timer);
    for(const child of active.values()) {
      child.kill("SIGTERM");
      setTimeout(() => { if (child.exitCode === null && !child.signalCode) child.kill("SIGKILL"); },7000).unref();
    }
    void finish();
  }
  const report = (child, role) => {
    // Forward a fixed vocabulary only. Raw exceptions can contain URLs, photos or customer data.
    for (const stream of [child.stdout, child.stderr]) {
      createInterface({input:stream}).on("line", line => {
        if (/^\s*✓ Ready in/.test(line)) console.log("PixelPup ready on http://127.0.0.1:"+(env.PP_PORT || 3020)+"/");
        else if (/^PP_TASK_ERROR (mail|privacy|payment|creation|print|storage|heartbeat)$/.test(line))
          alert(role, line.split(" ")[1]+"-failed");
        else if (/EADDRINUSE|uncaughtException|System request failed/.test(line)) alert(role,"runtime-error");
      });
    }
  };
  function launch(role) {
    if (stopping) return;
    if (role === "worker") fs.rmSync(beat,{force:true});
    const proc = spawn(process.execPath, args[role], {
      stdio:["ignore","pipe","pipe"],
      env:role==="money-gateway" ? {PATH:env.PATH,PP_MODE:"local",PP_DATA_DIR:root} : env
    });
    active.set(role,proc);
    report(proc,role);
    proc.started = Date.now();
    proc.on("error",() => alert(role,"start-failed"));
    proc.once("close", () => {
      active.delete(role);
      if (stopping) return void finish();
      const history = (attempts.get(role)||[]).filter(t=>Date.now()-t<60000);
      history.push(Date.now());
      attempts.set(role, history);
      alert(role, "unexpected-exit", history.length);
      if (history.length > 4) { alert(role,"restart-limit"); return shutdown(1); }
      const timer=setTimeout(() => {
        timers.delete(timer);
        launch(role);
      }, 600 * 2**(history.length - 1));
      timers.add(timer);
    });
  }
  env.PP_INSTANCE = randomUUID();
  if (control) {
    if(fs.existsSync(control)) {
      const {pid} = JSON.parse(fs.readFileSync(control,"utf8"));
      try { process.kill(pid, 0); throw Error("Already running"); }
      catch(e) { if(e.code!=="ESRCH") throw e; }
      fs.unlinkSync(control);
    }
    fs.writeFileSync(control, JSON.stringify({instance:env.PP_INSTANCE,pid:process.pid}), {flag:"wx",mode:0o600});
    monitor=setInterval(() => {
      try { if(fs.readFileSync(control+".request","utf8")===env.PP_INSTANCE) shutdown(); }
      catch(e) { if(e.code!=="ENOENT") alert("system","control-error"); }
    },300);
  }
  for (const role of Object.keys(args)) launch(role);
  for (const sig of ["SIGTERM","SIGINT"]) process.once(sig,() => shutdown());
  watchdog=setInterval(() => {
    const child=active.get("worker");
    if(!child || stopping) return;
    let last=child.started;
    try { last=Math.max(last,fs.statSync(beat).mtimeMs); } catch {}
    if (Date.now()-last>25000) { alert("worker","heartbeat-timeout"); child.kill("SIGKILL"); }
  },3000);
  return { shutdown, crash(role) {
    if (env.PP_TEST !== "1" || !["web","worker"].includes(role)) throw Error("Test service required");
    return active.get(role)?.kill("SIGKILL");
  }};
}
