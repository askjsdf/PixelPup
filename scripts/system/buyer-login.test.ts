import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { localCookie, challenge, loginDelivery, verify, who, logout } from "../../src/server/system/identity";
import { loginChannel, resendMail, validEmail } from "../../src/server/system/loginMail";
import { hash, tx } from "../../src/server/system/db";
import { signInReturn } from "../../src/lib/signInReturn";

assert.equal(process.env.PP_TEST, "1");
const email = "p.ip+blue@example.test";
const nextWindow = async (address = email) => tx(db => db.query(
  "update pp_limits set expires=now()-interval '1 second' where key=$1", ["mail:" + hash(address)]));
const sign = (c: {challenge:string;inbox?:string}) => verify({challenge:c.challenge,code:c.inbox});

test("S2.1 / A2.1 • two simulated buyer inboxes", async t => {
  await t.test("normalizes case but keeps dots and plus, refuses invalid and staff identities", async () => {
    for (const value of ["x..x@a.test","x@.test","x@a..test","x\r\n@a.test","x@-a.test"])
      assert.equal(validEmail(value),false);
    for (const address of ["owner@pixelpup.test","factoryb@pixelpup.test","customer@example.org"])
      await assert.rejects(challenge(address));
    assert.throws(() => loginChannel({NODE_ENV:"test",PP_MODE:"local", PP_SEND_MAIL:"1"}));
    assert.throws(() => loginChannel({NODE_ENV:"test",PP_MODE:"staging", PP_SEND_MAIL:"1"}));
  });
  await t.test("no signup on send, rate limit at 59s, replace old code, no disclosure from status", async () => {
    const old = await challenge(" P.IP+Blue@EXAMPLE.TEST ");
    assert.match(old.inbox!, /^\d{6}$/);
    assert.equal(old.masked,"p•••@example.test");
    assert.deepEqual(await loginDelivery(old.challenge), {state:"delivered"});
    await tx(async db => {
      assert.equal((await db.query("select 1 from users where email=$1",[email])).rowCount,0);
      await db.query("update pp_limits set expires=now()+interval '1 second' where key=$1", ["mail:"+hash(email)]);
    });
    await assert.rejects(challenge(email), {status:429});
    await nextWindow();
    const fresh = await challenge(email);
    assert.deepEqual(await loginDelivery(old.challenge), {state:"expired"});
    await assert.rejects(sign(old));
    const attempts = await Promise.allSettled([sign(fresh),sign(fresh),sign(fresh)]);
    assert.equal(attempts.filter(a=>a.status==="fulfilled").length,1);
    const win = attempts.find(a=>a.status==="fulfilled")!;
    assert.equal(win.value.user.email,email);
    const other = await sign(await challenge("pip+blue@example.test"));
    assert.notEqual(other.user.id,win.value.user.id);
    await logout(win.value.session);
    assert.equal(await who(win.value.session),null);
    assert.equal((await who(other.session))?.id,other.user.id);
    await nextWindow();
    const same = await sign(await challenge(email));
    assert.equal(same.user.id,win.value.user.id);
    await tx(async db => {
      for(const name of ["creative_jobs","money_payments","pp_box_orders","pp_queue"])
        assert.equal((await db.query("select 1 from "+name)).rowCount,0);
    });
  });
  await t.test("10 min TTL and five failed guesses close a ticket permanently",async()=>{
    await nextWindow();
    const c = await challenge(email);
    await tx(async db=>{
      const r=(await db.query("select extract(epoch from expires-created_at)::int ttl from challenges where id=$1",[c.challenge])).rows[0];
      assert.equal(r.ttl,600);
      await db.query("update challenges set expires=now() where id=$1",[c.challenge]);
    });
    await assert.rejects(sign(c));
    await nextWindow();
    const fresh=await challenge(email);
    for(let i=0;i<5;i++) await assert.rejects(verify({challenge:fresh.challenge,code:"000000"}));
    await assert.rejects(sign(fresh));
    assert.equal((await loginDelivery(fresh.challenge)).state,"expired");
  });
  await t.test("an expired tab can only resume the same buyer and preview sessions are port-specific",async()=>{
    assert.notEqual(localCookie("shop","3020"),localCookie("shop","3022"));
    assert.notEqual(localCookie("shop","3022"),localCookie("staff","3022"));
    const old=await sign(await challenge("return@example.test"));
    await logout(old.session);
    const other=await challenge("not-return@example.test");
    await assert.rejects(verify({challenge:other.challenge,code:other.inbox},old.session,old.user.id));
    await nextWindow("return@example.test");
    const c=await challenge("return@example.test");
    const restored=await verify({challenge:c.challenge,code:c.inbox},old.session,old.user.id);
    assert.equal(restored.user.id,old.user.id);
    assert.equal(await who(old.session),null);
  });
  await t.test("only review routes, no auto-confirm, no offsite return",()=>{
    const next=(s:string)=>signInReturn("?returnTo="+encodeURIComponent(s));
    for(const s of ["//outside.test","/lab/\\bad","/orders/../pay/","https://outside.test","/api/system/","/checkout/%2f"]) assert.equal(next(s),"");
    assert.equal(next("/lab/?project=p1&confirm=1&action=pay"),"/lab/?project=p1");
    assert.equal(next("/pay/?id=p1&returnTo=https%3A%2F%2Foutside.test"),"/pay/?id=p1");
    assert.equal(next("/admin/?id=1"),"/admin/");
  });
  await t.test("isolated transport • explicit rejection, retry with same key, delivery, no stored code",async()=>{
    const receipts:string[]=[];
    const remote = randomUUID();
    const cfg = {from:"login@example.test",recipients:[email,"other@example.test"],key:"mock"};
    let otp = "";
    const adapter = resendMail(cfg,async (url,options)=>{
      assert.equal(options?.redirect,"error");
      if(options?.method==="POST") {
        const req=JSON.parse(String(options.body));
        assert.deepEqual(req.to,[email]);
        otp=req.text.match(/\d{6}/)[0];
        receipts.push(new Headers(options.headers).get("Idempotency-Key")!);
        if(receipts.length===1)return new Response(null,{status:429,headers:{"retry-after":"0"}});
        return Response.json({id:remote});
      }
      assert.equal(url,"https://api.resend.com/emails/"+remote);
      return Response.json({id:remote,last_event:"delivered"});
    });
    await nextWindow();
    const e=await challenge(email,adapter);
    assert.equal(e.state,"accepted");
    assert.equal("inbox" in e,false);
    assert.equal(receipts.length,2);
    assert.equal(receipts[0],receipts[1]);
    assert.match(otp,/^\d{6}$/);
    await tx(async db=>{
      const audit=(await db.query("select * from pp_login_delivery where challenge_id=$1",[e.challenge])).rows[0];
      assert.equal(audit.attempts,2);
      assert(!Object.values(audit).includes(otp));
      await db.query("update pp_login_delivery set checked_at=now()-interval '10 seconds' where challenge_id=$1",[e.challenge]);
    });
    assert.equal((await loginDelivery(e.challenge,adapter)).state,"delivered");
    await assert.rejects(verify({challenge:e.challenge,code:otp})); // wrong environment
    await assert.rejects(challenge("unlisted@example.test",adapter));
    let sends=0;
    const interrupted=resendMail(cfg,async()=>{sends++;throw Error("lost reply")});
    await nextWindow();
    assert.equal((await challenge(email,interrupted)).state,"unknown");
    assert.equal(sends,1);
    await nextWindow();
    const failed=await challenge(email,resendMail(cfg,async()=>new Response(null,{status:422})));
    assert.equal(failed.state,"failed");
    await nextWindow();
    assert.equal((await sign(await challenge(email))).user.email,email);
  });
});
