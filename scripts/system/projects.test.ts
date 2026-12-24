import test from "node:test";
import { once } from "node:events";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { id, tx, type User } from "../../src/server/system/db";
import { account, photoUpload, personalFile } from "../../src/server/system/accounts";
import { projectRole, projects } from "../../src/server/system/projects";
import { creative, creativeTick } from "../../src/server/system/creative";
import { grant } from "../../src/server/system/moneyLedger";
import { commerce } from "../../src/server/system/commerce";
import { blank, bandanaSVG } from "../../src/lib/lab/project";
import sharp from "sharp";

test("S2 · saved projects, character history and protected cross-device editing", async t => {
  assert.equal(process.env.PP_TEST, "1");
  const buyer = (): User => ({ id:id(), role:"buyer", email:id()+"@example.test" });
  const me = buyer(), other = buyer();
  const sql = async (q:string,args:any[] = []) => tx(async db => (await db.query(q,args)).rows);
  for (const u of [me,other]) await sql("insert into users(id,email) values($1,$2)", [u.id,u.email]);
  const run = (op:string,d:Record<string,unknown>={},u=me): Promise<any> =>
    tx(db => projects(db,"project."+op,d,u));
  const fresh = { entry:"photo", name:"An idea for Milo", target:null };
  let saved = await run("save",fresh);
  const projectId = saved.id;
  await t.test("Keep one project ID from a blank idea through its first product, without a dummy pet",async()=>{
    assert.equal(saved.target,null);
    assert.equal(saved.pet_id,null);
    assert.equal((await sql("select * from pets")).length,0);
    saved = await run("save",{ ...fresh, id:projectId, revision:1, target:"bandana" });
    assert.equal(saved.id,projectId);
    assert.equal(saved.entry,"photo");
    assert.equal(saved.target,"bandana");
    assert.equal((await run("get",{id:projectId})).revision,2);
    await assert.rejects(run("save",{ ...fresh,placement:{ x:40,y:0,scale:150 }}));
    await assert.rejects(run("get",{ id:projectId },other));
    await assert.rejects(run("get",{ id:projectId },{...me,role:"owner"}));
  });
  const petId = id(), twin = id();
  for (const k of [petId,twin]) await sql("insert into pets(id,user_id,name) values($1,$2,'Milo')",[k,me.id]);
  const image = "data:image/webp;base64,"+readFileSync("public/gallery-art/captain-graphic-photo.webp").toString("base64");
  const a = await photoUpload({ petId, image, consent:true },me);
  const first = { ...fresh,id:projectId,revision:2,petId,assetId:a.id,target:"bandana" };
  await t.test("Reject a different account and a same-name pup, stale tab can compare, fork or replace a known revision",async()=>{
    await assert.rejects(run("save",{...first,petId:twin}));
    await assert.rejects(run("save",{...first,id:null},other));
    saved = await run("save",first);
    assert.equal(saved.previewId,a.previewId);
    await assert.rejects(run("save",first),/Another device/);
    const fork = await run("save",{...first,copy:true});
    assert.notEqual(fork.id,saved.id);
    assert.equal(fork.copied_from,saved.id);
    await assert.rejects(run("save",{...first,overwrite:true}),/Another device/);
    saved = await run("save",{...first,revision:saved.revision,name:"My pick",overwrite:true});
    assert.equal(saved.revision,4);
    assert.equal((await sql("select * from pp_project_versions where project_id=$1",[saved.id])).length,4);
    assert.equal((await run("list",{},other)).rows.length,0);
  });
  const character = (style:string,features:string,parentId?:string) => run("role",{
    id:projectId,revision:saved.revision,style,features,parentId,confirmed:true,reusable:true,
  });
  saved = await character("ink","Left eye patch");
  const ink = saved.role_id;
  saved = await character("wash","Blue collar");
  const wash = saved.role_id;
  const prefs = (key:string,u=me) => tx(db=>projectRole(db,u,petId,key,"creative"));
  await t.test("Versioned references are bound to the account and pet",async()=>{
    await assert.rejects(prefs(ink,other));
    await assert.rejects(run("save",{ ...first,id:null,petId:twin,roleId:ink }));
    await assert.rejects(character("wash","Missing parent"));
    await assert.rejects(character("wash","Wrong parent",ink));
    assert.equal((await prefs(ink)).version,1);
    assert.equal((await prefs(wash)).version,1);
  });
  await tx(db=>grant(db,me.id,id(),"manual",12));
  const works:any[]=[];
  const job = (k:string) => sql("select * from creative_jobs where id=$1",[k]).then(rows=>rows[0]);
  await t.test("One real sample, two character styles and three locally rendered designs, each previewed on a bandana",async()=>{
    for (const [n,style] of ["graphic","wash","wash"].entries()) {
      const options = { kind:"portrait",petId,sourceId:a.id,version:1,style,engine:"local",
        roleId:n ? wash : ink, traits:n ? "Blue collar" : "Left eye patch",
        price:4,mode:"paid",key:id(),title:"Milo "+(n+1),confirmed:true };
      if (n===0) await assert.rejects(creative("creative.save",{...options,traits:"Not the saved features"},me));
      const draft = await creative("creative.save",options,me);
      const task = await creative("creative.start",{ ...options,projectId:draft.id,rev:draft.rev },me);
      await creativeTick();
      const done = await job(task.id);
      assert.equal(done.status,"done");
      assert.equal(done.brief.roleId,options.roleId);
      const mockup = await run("save",{...first,copy:true,assetId:done.art_id,creativeId:draft.id,
        roleId:n ? wash : ink,placement:{x:n*3,y:0,scale:110+n*10}});
      const preview = await personalFile(me,mockup.previewId);
      const jpeg = await sharp(preview.bytes).jpeg().toBuffer();
      const local = "data:image/jpeg;base64,"+jpeg.toString("base64");
      assert.ok(bandanaSVG({...blank,target:"bandana",source:"local",local,placement:mockup.placement}).includes(local));
      assert.equal(mockup.role_id,n ? wash : ink);
      assert.equal(mockup.creative_id,draft.id);
      works.push(mockup);
    }
    assert.equal(new Set(works.map(x=>x.asset_id)).size,3);
    await assert.rejects(run("save",{...first,copy:true,assetId:works[0].asset_id,roleId:wash}));
  });
  await t.test("Earlier drafts restore once. An ambiguous reference goes to review and never migrates",async()=>{
    const d = { type:"creative",id:works[0].creative_id };
    const linked = await run("legacy",d);
    assert.equal(linked.asset_id,a.id);
    assert.equal((await run("legacy",d)).id,linked.id);
    await assert.rejects(run("legacy",d,other));
    await assert.rejects(run("save",{...fresh,petId:twin,creativeId:d.id}));
    const bad = id();
    await sql("insert into creative_projects(id,user_id,pet_id,kind,data) values($1,$2,$3,'portrait',$4)",
      [bad,me.id,twin,{sourceId:a.id}]);
    assert.deepEqual(await run("legacy",{...d,id:bad}),{review:true});
    assert.equal((await run("list")).legacy.find((l:any)=>l.id===bad).review,true);
    assert.equal((await sql("select * from pp_projects where creative_id=$1",[bad])).length,0);
  });
  await t.test("Updating watercolor leaves linework, saved art and approved production snapshot intact",async()=>{
    const main = works[1].asset_id;
    const call = (op:string,d:any):Promise<any>=>commerce("commerce."+op,d,me);
    const d = await call("save",{ body:{ pet:petId,tier:"core",color:"coral",main,note:"For Milo",items:{},faces:{} }});
    const proof = await call("proof",d);
    const approvals = Object.fromEntries(proof.rows.map((r:any)=>[r.key,r.hash]));
    const quote = await call("quote",{...d,approvals,address:{recipient:"Test Owner",street:"12 Test St",city:"Test City",state:"CA",zip:"90210",country:"US"}});
    await call("sign",{quote:quote.id,agree:true});
    const signature = () => sql("select digest,doc from pp_box_signatures where quote_id=$1",[quote.id]);
    const before = await signature();
    assert.equal(before.length,1);
    const old = await run("legacy",{type:"box",id:d.id});
    assert.equal(old.box_id,d.id);
    const update = await run("save",{ ...first,id:old.id,revision:old.revision,assetId:main,boxId:d.id,roleId:wash });
    await assert.rejects(run("save",{ ...first,id:old.id,revision:old.revision,boxId:d.id,overwrite:true }));
    assert.equal(update.box_version,d.revision);
    saved = await character("wash","Blue collar with a ribbon",wash);
    assert.equal((await prefs(saved.role_id)).version,2);
    assert.equal((await prefs(wash)).features,"Blue collar");
    assert.equal((await prefs(ink)).version,1);
    assert.equal((await run("get",{id:works[1].id})).role_id,wash);
    assert.deepEqual(await signature(),before);
  });
  await t.test("First editor saves attach both drafts atomically. A stale handoff creates no orphan", async()=>{
    const options={kind:"portrait",petId,sourceId:a.id,style:"wash",roleId:saved.role_id,
      traits:"Blue collar with a ribbon",labId:projectId,labRevision:saved.revision};
    const sketch=await creative("creative.save",options,me);
    const updated=await run("get",{id:projectId});
    assert.equal(updated.creative_id,sketch.id);
    assert.equal(updated.creative_version,1);
    const count=(await sql("select * from creative_projects")).length;
    await assert.rejects(creative("creative.save",options,me),/Another device/);
    assert.equal((await sql("select * from creative_projects")).length,count);
    const d=await commerce("commerce.save",{labId:projectId,labRevision:updated.revision,
      body:{pet:petId,tier:"core",main:a.id,color:"coral",note:"",items:{},faces:{}}},me);
    const current=await run("get",{id:projectId});
    assert.equal(current.creative_id,sketch.id);
    assert.equal(current.box_id,d.id);
    assert.equal(current.role_id,saved.role_id);
    await assert.rejects(creative("creative.start",{...options,projectId:sketch.id,rev:1,version:1,
      price:0,mode:"trial",engine:"local",confirmed:true,key:id(),roleId:""},me),/character/);
  });
  await t.test("Revoke one character independently, then remove the photo and retain paid artwork",async()=>{
    await assert.rejects(run("revoke",{roleId:wash},other));
    const trial={kind:"portrait",petId,sourceId:a.id,style:"wash",roleId:wash,traits:"Blue collar",
      price:0,mode:"trial",engine:"local",confirmed:true,key:id(),version:1};
    const queued=await creative("creative.start",trial,me);
    await run("revoke",{roleId:wash});
    await assert.rejects(creative("creative.start",{...trial,key:id()},me),/private/);
    await creativeTick();
    assert.equal((await job(queued.id)).status,"failed");
    await assert.rejects(prefs(wash),/private/);
    assert.equal((await prefs(ink)).style,"ink");
    await tx(db=>account(db,"asset.delete",{id:a.id,confirm:true},me));
    await assert.rejects(prefs(ink));
    await assert.rejects(run("get",{id:projectId}));
    await assert.rejects(personalFile(me,a.previewId));
    const retained = await run("get",{id:works[1].id});
    assert.ok(retained.previewId);
    assert.equal(retained.role_id,null);
    await personalFile(me,retained.previewId);
  });
});

test("A2.2 · independent mobile and desktop sessions share one project, third account denied", async t=>{
  const { createServer } = await import("node:http");
  const { default: handler } = await import("../../src/pages/api/system");
  const server = createServer(async (request,response)=>{
    const req = request as import("next").NextApiRequest;
    const res = response as import("next").NextApiResponse;
    req.cookies = Object.fromEntries((req.headers.cookie || "").split("; ").map(c=>c.split("=")));
    res.status = n=>{res.statusCode=n;return res;};
    res.json = data=>res.end(JSON.stringify(data));
    let body="";
    for await (const chunk of req) body+=chunk;
    req.body=JSON.parse(body);
    await handler(req,res);
  });
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>server.close());
  const port = (server.address() as import("node:net").AddressInfo).port;
  const origin = "http://127.0.0.1:"+port;
  async function device(email:string) {
    let cookie="";
    async function post(op:string,data:unknown={},status=200) {
      const result = await fetch(origin+"/api/system/",{method:"POST",headers:{cookie,origin,"Content-Type":"application/json"},
        body:JSON.stringify({op,data})});
      const body=await result.json();
      assert.equal(result.status,status,op+" "+String(body.error || ""));
      cookie=result.headers.get("set-cookie")?.split(";")[0] || cookie;
      return body.result;
    }
    const {challenge,inbox}=await post("auth.request",{email});
    await post("auth.verify",{challenge,code:inbox});
    return post;
  }
  const email = id()+"@example.test";
  const phone = await device(email);
  const blank = {entry:"bandana",target:"bandana",name:"Night walk",createKey:id()};
  const saved=await phone("project.save",blank);
  assert.equal((await phone("project.save",blank)).id,saved.id);
  await tx(db=>db.query("delete from pp_limits"));
  const desktop=await device(email), other=await device(id()+"@example.test");
  const restored=await desktop("project.get",{id:saved.id});
  assert.equal(restored.id,saved.id);
  assert.equal((await desktop("project.list")).rows.length,1);
  const changes={id:saved.id,revision:restored.revision,target:null,name:"Morning walk"};
  const updated=await desktop("project.save",changes);
  await phone("project.save",changes,409);
  const fork = {...changes,copy:true,createKey:id()};
  const copy=await phone("project.save",fork);
  assert.notEqual(copy.id,saved.id);
  assert.equal((await phone("project.save",fork)).id,copy.id);
  assert.equal((await phone("project.get",{id:saved.id})).revision,updated.revision);
  await other("project.get",{id:saved.id},404);
  await other("project.save",fork,404);
  await phone("auth.logout");
  await phone("project.get",{id:saved.id},401);
  assert.equal((await desktop("project.get",{id:saved.id})).name,changes.name);
});
