import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { S3Client, HeadObjectCommand, DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";

export type Store = {client:S3Client; Bucket:string};
type Claim = {key:string; proof:string; bucket:string};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const missing = (e:unknown) => ["NoSuchKey","NotFound"].includes((e as Error)?.name);
export async function removePrivate(store:Store | null, root:string, key:string, match?:string) {
  if(!uuid.test(key)) throw Error("Invalid object reference");
  try {
    if(store) await store.client.send(new DeleteObjectCommand({Bucket:store.Bucket,Key:key,IfMatch:match}));
    else await fs.unlink(path.join(root,"objects",key.slice(0,2),key));
  } catch(e) {
    if (store ? !missing(e) : (e as NodeJS.ErrnoException).code!=="ENOENT") throw e;
  }
}
async function removeClaim(store:Store, root:string, claim:Claim) {
  if (claim.bucket!==store.Bucket || !uuid.test(claim.key) || !uuid.test(claim.proof)) throw Error("Invalid cleanup claim");
  const head = await store.client.send(new HeadObjectCommand({Bucket:store.Bucket, Key:claim.key}))
    .catch(e=>{ if(!missing(e)) throw e; return null; });
  // Never delete a pre-existing object on a conditional-write conflict.
  if(!head || head.Metadata?.["pp-write"]!==claim.proof) return;
  if(!head.ETag) throw Error("Missing object revision");
  await removePrivate(store,root,claim.key,head.ETag);
}
export function prepare(store:Store, root:string, key:string, bytes:Buffer, mime:string) {
  const claim:Claim = {key, proof:randomUUID(), bucket:store.Bucket};
  const dir=path.join(root,"cleanup");
  const upload=store.client.send(new PutObjectCommand({
    Bucket:store.Bucket, Key:key, Body:bytes, ContentType:mime, IfNoneMatch:"*",
    Metadata:{"pp-write":claim.proof}
  })).then(()=>{});
  return {upload, async rollback() {
    try { await removeClaim(store,root,claim); }
    catch {
      // Only known rollbacks may be retried. A lost COMMIT is never sent here.
      await fs.mkdir(dir,{recursive:true,mode:0o700});
      const name=path.join(dir,claim.proof);
      await fs.writeFile(name,JSON.stringify(claim),{flag:"wx",mode:0o600});
      await fs.rename(name,name+".retry");
      console.error("PP_TASK_ERROR storage");
    }
  }};
}
export async function retryObjects(store:Store|null,root:string) {
  if(!store) return 0;
  const dir=path.join(root,"cleanup");
  const files=await fs.readdir(dir).catch(e=>{if(e.code!=="ENOENT") throw e; return [] as string[];});
  let done=0,failed=false;
  for (const name of files.filter(n=>n.endsWith(".retry")).slice(0,25)) {
    const file=path.join(dir,name);
    try {
      const claim:Claim=JSON.parse(await fs.readFile(file,"utf8"));
      if(name!==claim.proof+".retry") throw Error("Invalid retry file");
      await removeClaim(store,root,claim);
      await fs.unlink(file);
      done++;
    } catch { failed=true; }
  }
  if(failed) throw Error("Review pending private object cleanup");
  return done;
}
