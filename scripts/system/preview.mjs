// A separate, rebuildable rehearsal. Never modify the running 3020 server or its data.
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

process.umask(0o077);
const origin="http://127.0.0.1:3022";
const base=path.resolve(".local-preview");
const pointer=path.join(base,"active");
fs.mkdirSync(base,{recursive:true,mode:0o700});
function privateDir(dir) {
  const st=fs.lstatSync(dir);
  assert(st.isDirectory() && st.uid===process.getuid() && !(st.mode&0o077),"Private preview directory required");
}
privateDir(base);
const env={PATH:process.env.PATH,HOME:base,TMPDIR:process.env.TMPDIR||"/tmp",NEXT_TELEMETRY_DISABLED:"1",PP_PORT:"3022"};
const location=version=>{
  assert(/^[a-f0-9]{40}$/.test(version));
  return path.join(base,version);
};
const run=(cwd,args)=>execFileSync(process.execPath,args,{cwd,env,stdio:"inherit"});
const session=fs.existsSync(pointer)?fs.readFileSync(pointer,"utf8").trim():undefined;
if(process.argv[2]==="stop") {
  assert(session,"No preview registered");
  const cwd=location(session);
  privateDir(cwd);
  run(cwd,["scripts/system/local.mjs","stop"]);
} else {
  const version=execFileSync("git",["rev-parse","--verify","HEAD"],{encoding:"utf8"}).trim();
  const cwd=location(version);
  const ping=await fetch(origin+"/api/system/",{
    method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},
    body:JSON.stringify({op:"public.health"}),signal:AbortSignal.timeout(2500)
  }).catch(e=>{if(e.cause?.code!=="ECONNREFUSED") throw Error("Cannot verify preview port");});
  if(ping) {
    const health=await ping.json().catch(()=>null);
    assert(health?.result?.mode==="local" && health.result.checks?.worker && session===version,
      "Port 3022 is busy or an older build is running. Stop the existing preview first.");
    console.log("Already running",origin+"/lab/");
  } else {
    if(!fs.existsSync(cwd)) {
      const stage=fs.mkdtempSync(path.join(base,"build-"));
      try {
        const data=execFileSync("git",["archive",version],{maxBuffer:128*1024*1024});
        execFileSync("tar",["-xf","-","-C",stage],{input:data});
        fs.cpSync("node_modules",path.join(stage,"node_modules"),{recursive:true,verbatimSymlinks:true,mode:fs.constants.COPYFILE_FICLONE});
        run(stage,["scripts/system/runtime.mjs"]);
        run(stage,["scripts/system/local.mjs","build"]);
        fs.renameSync(stage,cwd);
      } finally { fs.rmSync(stage,{recursive:true,force:true}); }
    }
    privateDir(cwd);
    run(cwd,["scripts/system/runtime.mjs"]);
    fs.writeFileSync(pointer,version,{mode:0o600});
    const service=spawn(process.execPath,["scripts/system/local.mjs","start"],{cwd,env,stdio:"inherit"});
    for(const sig of ["SIGINT","SIGTERM"]) process.once(sig,()=>service.kill("SIGTERM"));
    const [code]=await once(service,"exit");
    process.exitCode=code??1;
  }
}
