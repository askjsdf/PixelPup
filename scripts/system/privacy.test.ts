import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tx, root, id, type User } from "../../src/server/system/db";
import { photoUpload, personalFile, account } from "../../src/server/system/accounts";
import { creative, creativeTick } from "../../src/server/system/creative";
import { ops } from "../../src/server/system/ops";
import { grant, wallet } from "../../src/server/system/moneyLedger";
import { expireArtwork, purgeTick } from "../../src/server/system/privacy";
import { accessHelp } from "../../src/server/system/accessHelp";
import { projectAsset } from "../../src/server/system/projects";
assert.equal(process.env.PP_TEST,"1");
const user = (role:User["role"]="buyer"):User=>({id:id(),email:id()+"@example.test",role});
const u=user(), v=user(), staff=user("operator"), owner=user("owner");
const sql = (s:string,args:any[]=[])=>tx(async db=>(await db.query(s,args)).rows);
const call = (op:string,data:any,who=u):Promise<any>=>tx(db=>account(db,op,data,who));
const desk = (op:string,data:any,who=staff):Promise<any>=>tx(db=>ops(db,op,data,who));
const disk = (s:string)=>existsSync(join(root,"objects",s.slice(0,2),s));
const photo = "data:image/webp;base64,"+readFileSync("public/gallery-art/otto-photo.webp").toString("base64");

test("S2.4 • consent, deletion, expiry and human access recovery", async t=>{
  for (const a of [u,v,staff,owner]) await sql("insert into users(id,email,role) values($1,$2,$3)",[a.id,a.email,a.role]);
  const petId=(await call("pet.save",{name:"Otto"})).id;
  const a=await photoUpload({image:photo,petId,consent:true},u);
  const params = {kind:"portrait",petId,sourceId:a.id,style:"club",title:"Our MVP",version:1,
    price:0,confirmed:true,mode:"trial",engine:"local"};
  await t.test("account-free support • public case ID does not reveal a response",async()=>{
    const help=(data:any):Promise<any>=>tx(db=>accessHelp(db,data));
    const r=await help({action:"open",body:"The latest login email has not arrived."});
    const queue=await desk("ops.overview",{});
    assert.equal(queue.accessHelp[0].id,r.id);
    assert(!JSON.stringify(queue.accessHelp).includes(r.receipt));
    await assert.rejects(help({action:"read",receipt:r.id}));
    await assert.rejects(help({action:"open",body:"This is my code 123456."}));
    const reply={id:r.id,reply:"Try your most recent code."};
    await assert.rejects(desk("ops.replyAccess",reply,v));
    await desk("ops.replyAccess",reply);
    await assert.rejects(desk("ops.replyAccess",reply));
    const result=await help({action:"read",receipt:r.receipt});
    assert.equal(result.reply,reply.reply);
    assert(!("body" in result || "lookup_hash" in result));
  });
  await t.test("closing a case cannot silently erase a credit balance",async()=>{
    await tx(db=>grant(db,u.id,id(),"manual",20));
    const item=await call("support.open",{category:"account-closure",body:"I would like to close my account."});
    const reply={id:item.id,status:"closed",reply:"All done."};
    await assert.rejects(desk("ops.respond",reply,staff),{status:403});
    await assert.rejects(desk("ops.respond",reply,owner),{status:409});
    assert.equal((await tx(db=>wallet(db,u.id))).available,20);
    assert.equal((await sql("select status from pp_tickets where id=$1",[item.id]))[0].status,"open");
  });
  await t.test("withdrawn private-storage grant blocks project, model, library and download",async()=>{
    const p=await photoUpload({image:photo,petId,consent:true},u);
    await sql("update pp_consents set revoked=now() where ref=$1 and purpose='private-storage'",[p.id]);
    await assert.rejects(tx(db=>projectAsset(db,u,petId,p.id)));
    await assert.rejects(creative("creative.start",{...params,sourceId:p.id,key:id()},u));
    await assert.rejects(personalFile(u,p.previewId));
    assert(!(await call("me",{})).assets.some((i:any)=>i.id===p.id));
  });
  const make = async (mode:string)=>{
    const job=await creative("creative.start",{...params,mode,price:mode==="trial"?0:4,key:id()},u);
    await creativeTick();
    const r=(await sql("select *,extract(epoch from (expires_at-finished_at))/86400 as days from creative_jobs where id=$1",[job.id]))[0];
    assert.equal(r.status,"done");
    return r;
  };
  const trial=await make("trial"), paid=await make("paid");
  await t.test("30 and 365 day windows • one warning within seven days", async()=>{
    assert.equal(+trial.days,30); assert.equal(+paid.days,365);
    await sql("update creative_jobs set expires_at=now()+interval '7 days' where id=$1",[trial.id]);
    await creativeTick(); await creativeTick();
    assert.equal((await sql("select 1 from pp_notifications where kind='creative' and message like 'Your artwork expires%'")).length,1);
  });
  await t.test("withdraw gallery, deny old URLs, remove trial files and preserve purchased copies", async()=>{
    const permission=await call("account.grant",{id:paid.art_id,confirm:true});
    await sql("insert into pp_posts(id,type,state,draft,published) values($1,'case','public','{}',$2)",[id(),{grant:permission.id}]);
    const scope=await call("asset.impact",{id:a.id});
    assert.equal(scope.grants.length,1);assert.equal(scope.unclaimed,1);
    await call("asset.delete",{id:a.id,confirm:true});
    assert.equal((await sql("select state from pp_posts where published->>'grant'=$1",[permission.id]))[0].state,"offline");
    await assert.rejects(personalFile(u,a.previewId));
    await assert.rejects(personalFile(u,trial.preview_id));
    await assert.rejects(personalFile(v,paid.result.files.archive));
    await purgeTick();assert.equal(disk(a.previewId),false);
    assert((await expireArtwork())>0); assert.equal(await expireArtwork(),0);
    assert.equal(disk(trial.preview_id),false);
    assert((await personalFile(u,paid.result.files.archive)).bytes.length>0);
    await sql("update creative_jobs set expires_at=now() where id=$1",[paid.id]);
    await sql("update creative_files set expires_at=now() where job_id=$1",[paid.id]);
    await expireArtwork();assert.equal(disk(paid.result.files.archive),false);
    await assert.rejects(personalFile(u,paid.result.files.archive));
  });
});
