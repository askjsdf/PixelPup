import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const full=process.argv.includes("--full");
const tree=git("write-tree");
const revision=git("rev-parse","HEAD");
const root=fs.mkdtempSync(path.join(os.tmpdir(),"pp-qa-"));
const web=path.join(root,"web");
const report={ started:new Date().toISOString(), revision, tree, mode:full?"full":"commit",
  node:process.version, packages:"local copy + locked versions", passed:[], result:"failed" };
const env={ PATH:process.env.PATH,HOME:root,TMPDIR:root,NEXT_TELEMETRY_DISABLED:"1",
  npm_config_offline:"true",npm_config_update_notifier:"false",npm_config_fund:"false",npm_config_audit:"false" };
const digest=file=>createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const step=(name,command,args,cwd=web)=>{
  console.log("•",name);
  report.current=name;
  execFileSync(command,args,{cwd,env,stdio:"inherit",timeout:360000});
  report.passed.push(name);
};
const node=(name,...args)=>step(name,process.execPath,args);
const npm=(name)=>step(name,"npm",["run",name]);
const forbidden=/(^|\/)(\.env[^/]*|\.npmrc|\.local-[^/]*|\.next[^/]*|node_modules|[^/]+\.(key|pem|p12|sqlite\w*|dump|log|db|zip|bak))(\/|$)/i;
const sensitive=/(?:sk-[a-zA-Z0-9_-]{24,}|AKIA[A-Z0-9]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{30,}|postgres(?:ql)?:\/\/[^\s:]+:[^\s@]{16,}@)/;
try {
  // Staged bytes only. Untracked work, private data and live builds are never copied.
  report.current="guard";
  const files=git("ls-files","-z").split("\0").filter(Boolean);
  for(const f of files) assert(!forbidden.test(f),"Private or generated file staged: "+f);
  assert(!/^1[26]0000 /m.test(git("ls-files","-s")),"Symlinks and nested repositories require review");
  execFileSync("git",["clone","--quiet","--local","--no-checkout",".",web],{env});
  execFileSync("git",["checkout-index","--all","--prefix="+web+"/"]);
  for(const f of files) {
    const b=fs.readFileSync(path.join(web,f));
    if(!b.includes(0)) assert(!sensitive.test(b.toString()),"Possible credential in "+f);
  }
  report.files=files.length;
  report.lock=digest(path.join(web,"package-lock.json"));
  report.passed.push("guard");
  fs.cpSync("node_modules",path.join(web,"node_modules"),{recursive:true,verbatimSymlinks:true,mode:fs.constants.COPYFILE_FICLONE});
  node("runtime","scripts/system/runtime.mjs",...(process.argv.includes("--candidate-24") ? ["--candidate-24"] : []));
  node("environment","--test","scripts/system/environment.test.mjs");
  npm("test:captain");
  node("studio","--import","tsx","--test",...files.filter(f=>/^scripts\/system\/lab.*\.test\.ts$/.test(f)));
  node("direct-agent","--experimental-strip-types","--test","--test-name-pattern=direct","scripts/system/agent-lab/compare.test.mts");
  node("objects","scripts/system/local.mjs","exec","scripts/system/objects.test.ts");
  npm("typecheck");
  npm("system:build");
  report.build=fs.readFileSync(path.join(web,".next-system/BUILD_ID"),"utf8").trim();
  if(full) {
    node("cold-start","scripts/system/cold-start.mjs");
    npm("system:test");
    node("commerce","scripts/system/commerce-lab/run.mjs");
    node("migration","scripts/system/migration-check.mjs","--embedded");
    node("private-store","--test","scripts/system/storage-lab/check.test.mjs");
    node("object-delivery","scripts/system/migration-check.mjs","--embedded","http-fixture");
    npm("system:smoke");
    npm("system:resilience");
    npm("system:recovery");
    npm("build:static");
  }
  assert.equal(git("write-tree"),tree,"Index changed while checks ran");
  report.result="passed";
  console.log("PASS", report.mode, tree, report.build);
} finally {
  report.finished=new Date().toISOString();
  fs.mkdirSync(".local-checks",{recursive:true, mode:0o700});
  fs.writeFileSync(".local-checks/"+Date.now()+"-"+tree.slice(0,12)+".json",JSON.stringify(report,null,2)+"\n",{mode:0o600});
  fs.rmSync(root,{recursive:true,force:true});
}
