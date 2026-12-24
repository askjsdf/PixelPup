import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { S3Client } from "@aws-sdk/client-s3";
import { tx, id, putFile, readFile, storageTick, type User } from "../../src/server/system/db";
import { account, photoUpload, personalFile } from "../../src/server/system/accounts";
import { purgeTick } from "../../src/server/system/privacy";
assert.equal(process.env.PP_TEST,"1");
test("S1.4 · simulated private S3, isolated from the network", async t => {
  const objects = new Map<string,{data:Buffer;meta:Record<string,string>}>();
  let lose=false, reject=false, conflict=false, unavailable=false;
  t.mock.method(S3Client.prototype,"send",async (cmd:any)=>{
    const {Key:key,Body,Metadata,IfMatch}=cmd.input;
    const row=objects.get(key);
    assert.equal(cmd.input.Bucket,"pp-sandbox");
    switch(cmd.constructor.name){
      case "PutObjectCommand":
        assert.equal(cmd.input.IfNoneMatch,"*");
        if(reject) throw Error("rejected");
        if(conflict) {
          objects.set(key,{data:Buffer.from("existing"),meta:{"pp-write":id()}});
          throw Error("precondition");
        }
        assert.equal(row,undefined);
        objects.set(key,{data:Buffer.from(Body),meta:Metadata});
        if(lose) throw Error("lost reply");
        return {};
      case "HeadObjectCommand":
        if(!row) throw Object.assign(Error(),{name:"NotFound"});
        return {Metadata:row.meta, ETag:"v1"};
      case "DeleteObjectCommand":
        if(unavailable) throw Error("unavailable");
        if(IfMatch) assert.equal(IfMatch,"v1");
        objects.delete(key);
        return {};
      case "GetObjectCommand":
        assert(row);
        return {Body:{transformToByteArray:async()=> row.data}};
      default: throw Error("unrecognized S3 operation");
    }
  });
  Object.assign(process.env,{PP_S3_BUCKET:"pp-sandbox",PP_S3_KEY:"fake",PP_S3_SECRET:"fake",PP_S3_ENDPOINT:"https://fake.invalid"});
  const user:User = {id:id(),role:"buyer",email:"private@example.test"};
  await tx(db=>db.query("insert into users(id,email) values($1,$2)",[user.id,user.email]));
  const bytes=Buffer.from("fictional");
  const store=()=>tx(db=>putFile(db,user.id,bytes,"text/plain","synthetic"));
  await t.test("failed before write, lost response, and known rollback remove only new objects",async()=>{
    reject=true; await assert.rejects(store(),/rejected/); reject=false;
    lose=true; await assert.rejects(store(),/lost reply/); lose=false;
    await assert.rejects(tx(async db=>{
      await Promise.all([putFile(db,user.id,bytes,"text/plain","a"),putFile(db,user.id,bytes,"text/plain","b")]);
      throw Error("rule refused");
    }),/rule refused/);
    assert.equal(objects.size,0);
  });
  await t.test("conflict never removes existing object",async()=>{
    conflict=true; await assert.rejects(store(),/precondition/); conflict=false;
    assert.equal(objects.size,1);
    assert.equal([...objects.values()][0].data.toString(),"existing");
  });
  await t.test("delayed deletion survives retry and cannot erase a committed object",async()=>{
    const saved=await store();
    unavailable=lose=true; await assert.rejects(store(),/lost reply/); lose=false;
    await assert.rejects(storageTick(),/pending/);
    unavailable=false;
    assert.equal(await storageTick(),1);
    assert.equal(await storageTick(),0);
    assert.equal(objects.size,2);
    await assert.rejects(tx(db=>readFile(db,id(),saved)),/not available/);
    assert.deepEqual(await tx(db=>readFile(db,user.id,saved)),bytes);
    objects.get(saved)!.data=Buffer.from("changed");
    await assert.rejects(tx(db=>readFile(db,user.id,saved)),/review/);
  });
  await t.test("withdraw, deny downloads, failed deletion, then retry and close exactly once",async()=>{
    const call=(op:string,d:any)=>tx(db=>account(db,op,d,user));
    const pet=await call("pet.save",{name:"Pixel"}) as {id:string};
    const image="data:image/webp;base64,"+readFileSync("public/gallery-art/otto-photo.webp").toString("base64");
    const file=await photoUpload({petId:pet.id,image,consent:true},user);
    assert(objects.has(file.previewId));
    await call("asset.delete",{id:file.id,confirm:true});
    await assert.rejects(personalFile(user,file.previewId));
    unavailable=true;
    assert.equal(await purgeTick(),1);
    assert(objects.has(file.previewId));
    assert.equal(await purgeTick(),0);
    unavailable=false;
    await tx(db=>db.query("update pp_queue set available=now() where kind='purge'"));
    assert.equal(await purgeTick(),1);
    assert(!objects.has(file.previewId));
    assert.equal(await purgeTick(),0);
    assert.equal(((await call("me",{})) as any).tickets[0].status,"closed");
  });
});
