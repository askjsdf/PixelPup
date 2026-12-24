import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import { Agent } from "node:https";
import path from "node:path";

export async function certificate(dir) {
  await fs.mkdir(dir,{mode:0o700,recursive:true});
  const caFile=path.join(dir,"rustfs_cert.pem"), keyFile=path.join(dir,"rustfs_key.pem");
  execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1",
    "-subj","/CN=127.0.0.1","-addext","subjectAltName=IP:127.0.0.1",
    "-keyout",keyFile,"-out",caFile],
    {env:{PATH:process.env.PATH,HOME:dir,TMPDIR:dir},stdio:"ignore",cwd:dir});
  const cert=await fs.readFile(caFile);
  return {caFile,cert,keyFile,requestHandler:{
    httpsAgent:new Agent({ca:cert}),connectionTimeout:1500,requestTimeout:15000,
  }};
}
