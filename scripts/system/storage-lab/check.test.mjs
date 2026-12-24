// Synthetic files only. Run from web with node --test scripts/system/storage-lab/check.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import { request } from "node:https";
import { once } from "node:events";
import { PutObjectCommand, HeadObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { openStorage } from "./index.mjs";

const mode=process.env.PP_STORAGE_TEST_MODE || "http-fixture";
const cmd=(s,K,Key,options={})=>s.client.send(new K({Bucket:s.Bucket,Key,...options}));
const put=(s,key,Body)=>cmd(s,PutObjectCommand,key,{Body,IfNoneMatch:"*",Metadata:{"pp-write":randomUUID()}});
const head=(s,key)=>cmd(s,HeadObjectCommand,key);
const get=async(s,key)=>Buffer.from(await (await cmd(s,GetObjectCommand,key)).Body.transformToByteArray());
const remove=(s,key,IfMatch)=>cmd(s,DeleteObjectCommand,key,{IfMatch});
const checkStatus=status=>error=>error.$metadata?.httpStatusCode===status;
async function anonymous(s,key){
  const req=request(s.endpoint+"/"+s.Bucket+"/"+key,{method:"GET",ca:await fs.readFile(s.caFile),agent:false});
  const response=once(req,"response");
  req.end();
  const [res]=await response;
  res.resume();
  await once(res,"end");
  return res.statusCode;
}
test("S1.4 · "+mode+" · AWS SDK over loopback TLS",async t=>{
  const s=await openStorage({mode});
  t.after(()=>s.close());
  const bytes=Buffer.from("synthetic dog portrait");
  const key=randomUUID();
  await t.test("anonymous GET denied on an existing private object",async()=>{
    await put(s,key,bytes);
    assert.deepEqual(await get(s,key),bytes);
    assert.equal(await anonymous(s,key),403);
    const row=await head(s,key);
    assert(row.ETag);
    assert.equal(row.ContentLength,bytes.length);
    assert(row.Metadata["pp-write"]);
  });
  await t.test("If-None-Match prevents accidental overwrite",async()=>{
    await assert.rejects(put(s,key,Buffer.from("duplicate")),checkStatus(412));
    assert.deepEqual(await get(s,key),bytes);
  });
  await t.test("stale If-Match cannot delete replacement, correct ETag can",async()=>{
    const other=randomUUID();
    const item=await put(s,other,Buffer.from("rev A"));
    await remove(s,other,item.ETag);
    const next=await put(s,other,Buffer.from("rev B"));
    assert.notEqual(item.ETag,next.ETag);
    await assert.rejects(remove(s,other,item.ETag),checkStatus(412));
    assert.equal((await get(s,other)).toString(),"rev B");
    await remove(s,other,next.ETag);
    await assert.rejects(head(s,other),checkStatus(404));
  });
  if(mode==="http-fixture") await t.test("wire failure before and after acceptance; retry a failed cleanup",async()=>{
    const k=randomUUID();
    s.failOnce("put");
    await assert.rejects(put(s,k,bytes),checkStatus(503));
    await assert.rejects(head(s,k),checkStatus(404));
    s.failOnce("response");
    await assert.rejects(put(s,k,bytes));
    const {ETag}=await head(s,k);
    s.failOnce("delete");
    await assert.rejects(remove(s,k,ETag),checkStatus(503));
    assert.deepEqual(await get(s,k),bytes);
    await remove(s,k,ETag);
    await assert.rejects(head(s,k),checkStatus(404));
  });
});

import os from "node:os";
import path from "node:path";
import { snapshot, restore } from "./snapshot.mjs";
test("S1.4 · "+mode+" · independent bucket restore after source shutdown", async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"pp-snapshot-lab-"));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const backup=path.join(dir,"backup");
  const source=await openStorage({mode});
  const a=randomUUID(),b=randomUUID();
  const first=Buffer.from("synthetic private photo"),second=Buffer.from("synthetic production file");
  let digest;
  try {
    await put(source,a,first);
    await put(source,b,second);
    const manifest=await snapshot(source,backup);
    assert.equal(manifest.count,2);
    digest=manifest.digest;
    await assert.rejects(snapshot(source,backup),{code:"EEXIST"});
  } finally { await source.close(); }
  const target=await openStorage({mode});
  t.after(()=>target.close());
  assert.notEqual(source.Bucket,target.Bucket);
  await assert.rejects(restore(target,backup,"wrong"),/Manifest mismatch/);
  await fs.writeFile(path.join(backup,b),"corrupted");
  await assert.rejects(restore(target,backup,digest),/Object mismatch/);
  assert.deepEqual(await target.keys(),[]);
  await fs.writeFile(path.join(backup,b),second);
  assert.equal(await restore(target,backup,digest),2);
  assert.equal(await anonymous(target,a),403);
  assert.deepEqual(await get(target,a),first);
  assert.deepEqual(await get(target,b),second);
  await assert.rejects(restore(target,backup,digest),/Empty target required/);
});
