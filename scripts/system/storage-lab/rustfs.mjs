// macOS ARM64 release only. No ambient cloud configuration, no reusable keys.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import os from "node:os";
import { createServer } from "node:net";
import { certificate } from "./tls.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { S3Client, CreateBucketCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";

const binDigest = "279aaef07730a454d127480e1718ba1bd358a92a3e561c9f28aa2066925eba7b";
async function port() {
  const s=createServer().listen(0,"127.0.0.1");
  await once(s,"listening");
  const n=s.address().port;
  await new Promise(resolve=>s.close(resolve));
  return n;
}
export async function openRustFS({binary,Bucket,region,credentials}) {
  assert(binary && path.isAbsolute(binary),"Use an absolute path to the verified release");
  const digest=createHash("sha256");
  for await (const chunk of createReadStream(binary)) digest.update(chunk);
  assert.equal(digest.digest("hex"),binDigest,"RustFS release hash mismatch");
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pp-storage-"));
  const data=path.join(dir,"data");
  const tls=path.join(dir,"tls");
  let proc, client, stopped, closed=false;
  const cleanEnv={PATH:process.env.PATH,HOME:dir,TMPDIR:dir};
  async function close() {
    if(closed) return;
    closed=true;
    client?.destroy();
    if(proc?.pid && proc.exitCode===null && !proc.signalCode) {
      proc.kill("SIGTERM");
      const force=setTimeout(()=>proc.kill("SIGKILL"),5000);
      try { await stopped; } finally { clearTimeout(force); }
    }
    await fs.rm(dir,{recursive:true,force:true});
  }
  try {
    await fs.mkdir(data,{mode:0o700});
    const {caFile,requestHandler}=await certificate(tls);
    const address="127.0.0.1:"+await port();
    proc=spawn(binary,["server","--address",address,"--tls-path",tls,data],{
      cwd:dir, stdio:"ignore",env:{
        ...cleanEnv, RUSTFS_ACCESS_KEY:credentials.accessKeyId,RUSTFS_SECRET_KEY:credentials.secretAccessKey,
        RUSTFS_CONSOLE_ENABLE:"false",RUSTFS_CONSOLE_ADDRESS:"127.0.0.1:0",RUSTFS_REGION:region,
        RUSTFS_OBS_LOG_DIRECTORY:path.join(dir,"logs"), RUSTFS_OBS_ENDPOINT:""
      }
    });
    await once(proc,"spawn");
    stopped=once(proc,"exit");
    const endpoint="https://"+address;
    client=new S3Client({endpoint,region,credentials,forcePathStyle:true,maxAttempts:1,
      requestHandler
    });
    for(let n=0;n<120;n++){
      if(proc.exitCode!==null || proc.signalCode) throw Error("RustFS exited during setup");
      try { await client.send(new CreateBucketCommand({Bucket})); break; }
      catch(e) {
        if(n===119 || (!["ECONNREFUSED","ECONNRESET","TimeoutError"].includes(e.code) &&
          !["ServiceUnavailable","XMinioServerNotInitialized","SlowDown"].includes(e.name) &&
          e.$metadata?.httpStatusCode!==503)) throw e;
        await delay(250);
      }
    }
    return {mode:"rustfs",client,credentials,region,endpoint,Bucket,close,caFile,
      async keys(){return (await client.send(new ListObjectsV2Command({Bucket}))).Contents?.map(x=>x.Key)||[];}
    };
  } catch(e) { await close(); throw e; }
}
