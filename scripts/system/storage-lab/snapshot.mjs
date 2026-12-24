// Only for operator-controlled S1 synthetic samples on an isolated loopback bucket.
// This takes an offline snapshot. Never use it instead of versioned cloud backups.
import { createHash } from "node:crypto";
import path from "node:path";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
import { HeadObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";

const fingerprint = bytes => createHash("sha256").update(bytes).digest("hex");
const isId = key => typeof key==="string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(key);
const checkLab = s => {
  assert(/^https:\/\/127\.0\.0\.1:\d+$/.test(s.endpoint) && /^pp-[a-f0-9]{16}-sandbox$/.test(s.Bucket),
    "Loopback test bucket required");
  assert(["rustfs","http-fixture"].includes(s.mode));
};
async function read(s,Key) {
  const res=await s.client.send(new GetObjectCommand({Bucket:s.Bucket,Key}));
  return {bytes:Buffer.from(await res.Body.transformToByteArray()), mime:res.ContentType, owner:res.Metadata?.["pp-write"]};
}
export async function snapshot(s,dir) {
  checkLab(s);
  const keys=await s.keys();
  assert(keys.length && keys.length<1000 && keys.every(isId),"Small, nonempty UUID object set required");
  await fs.mkdir(dir,{mode:0o700});
  const objects=[];
  for(const key of keys.sort()) {
    const {bytes,mime,owner}=await read(s,key);
    assert(isId(owner),"Missing transaction reference");
    await fs.writeFile(path.join(dir,key),bytes,{flag:"wx",mode:0o600});
    objects.push({key,mime,owner,size:bytes.length,digest:fingerprint(bytes)});
  }
  const payload=JSON.stringify({version:1,source:s.Bucket,objects})+"\n";
  await fs.writeFile(path.join(dir,"manifest.json"),payload,{flag:"wx",mode:0o600});
  return {count:objects.length,digest:fingerprint(payload)};
}
async function safeBytes(dir,name) {
  const f=path.join(dir,name);
  const st=await fs.lstat(f);
  assert(st.isFile() && st.nlink===1 && (st.mode&0o077)===0,"Private regular file required");
  return fs.readFile(f);
}
export async function restore(s,dir,digest) {
  checkLab(s);
  const st=await fs.lstat(dir);
  assert(st.isDirectory() && (st.mode&0o077)===0,"Private backup directory required");
  const manifest=await safeBytes(dir,"manifest.json");
  assert(fingerprint(manifest)===digest,"Manifest mismatch");
  const {version,source,objects}=JSON.parse(manifest);
  assert(version===1 && source!==s.Bucket && Array.isArray(objects) && objects.length && objects.length<1000);
  assert.equal(new Set(objects.map(o=>o.key)).size,objects.length);
  assert.equal((await s.keys()).length,0,"Empty target required");
  const verify=async item=>{
    assert(isId(item.key) && isId(item.owner),"Invalid object id");
    const bytes=await safeBytes(dir,item.key);
    assert(bytes.length===item.size && fingerprint(bytes)===item.digest,"Object mismatch");
    return bytes;
  };
  // Never start writes on an already corrupt sample. A failed target is discarded
  // by the caller via close(), not overwritten or reused.
  for(const item of objects) await verify(item);
  for(const item of objects) {
    const ref={Bucket:s.Bucket,Key:item.key};
    await s.client.send(new PutObjectCommand({...ref,Body:await verify(item),ContentType:item.mime,
      Metadata:{"pp-write":item.owner},IfNoneMatch:"*"}));
    const head=await s.client.send(new HeadObjectCommand(ref));
    assert.equal(head.ContentLength,item.size);
    const saved=await read(s,item.key);
    assert.equal(fingerprint(saved.bytes),item.digest);
    assert.equal(saved.mime,item.mime);
    assert.equal(saved.owner,item.owner);
  }
  assert.deepEqual((await s.keys()).sort(),objects.map(item=>item.key).sort());
  return objects.length;
}
