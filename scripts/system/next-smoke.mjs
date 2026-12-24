// Runs only on the dedicated isolated "rehearse" listener. No live credentials or outside requests.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { credentials } from "./staff-fixture.mjs";
import fs from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { unzipSync } from "fflate";
const base = "http://127.0.0.1:" + process.env.PP_PORT;
const fault = !!process.send;
async function restart(role) {
  const log = process.env.PP_DATA_DIR + "/alerts.ndjson";
  const hasAlert = () => fs.existsSync(log) && fs.readFileSync(log, "utf8").trim().split("\n")
    .map(line => JSON.parse(line)).some(a=>a.role === role && a.event === "unexpected-exit");
  assert(!hasAlert());
  process.send(role);
  let sawFailure = false;
  for (let n = 0; n < 130; n++) {
    await wait(100);
    try {
      const ping = await fetch(base + "/api/system/", {
        method:"POST",headers:{Origin:base,"Content-Type":"application/json"},
        body:'{"op":"public.health"}',signal:AbortSignal.timeout(1600)
      });
      if (ping.status === 503) sawFailure = true;
      const status = (await ping.json()).result;
      if (sawFailure && hasAlert() && status?.check === process.env.PP_CHECK_ID) {
        assert.deepEqual(status.checks, {database:true,storage:true,worker:true});
        console.log("✓ A1.2",role,"failure detected, alert and restart verified");
        return;
      }
    } catch { sawFailure = true; }
  }
  assert.fail("Recovery deadline exceeded for " + role);
}
async function takeover(user) {
  const { Client } = await import("pg");
  const db = new Client({connectionString:process.env.PP_DATABASE_URL});
  await db.connect();
  const key = randomUUID();
  try {
    await db.query("insert into pp_queue(id,kind,body,attempts,lease,available) values ($1,'mail',$2,1,$3,now()+interval '20 seconds')",
      [key,JSON.stringify({userId:user,message:"synthetic takeover"}),randomUUID()]);
    await restart("worker");
    await db.query("update pp_queue set available=now()-interval '1 second' where id=$1",[key]);
    async function delivered(tries) {
      for(let n=0; n<55; n++){
        await wait(150);
        const row = (await db.query("select attempts,done,(select count(*) from pp_mail where id=$1) n from pp_queue where id=$1",[key])).rows[0];
        if (row.done && row.attempts===tries && Number(row.n)===1) return;
      }
      assert.fail("Expired lease was not reclaimed exactly once");
    }
    await delivered(2);
    await db.query("update pp_queue set done=null,available=now() where id=$1",[key]);
    await delivered(3);
    console.log("✓ A1.2 expired lease taken over, replay produces only one local notification");
  } finally { await db.end(); }
}
assert.ok(process.env.PP_TEST === "1" && process.env.PP_CHECK_ID, "Run npm run system:smoke");
let up;
for (let i = 0; i < 80; i++) {
  try {
    const ping = await fetch(base + "/api/system/", {
      method: "POST",
      headers: { Origin: base, "Content-Type": "application/json" },
      body: '{"op":"public.health"}',
    });
    up = (await ping.json()).result?.check;
    if (up) break;
  } catch {}
  await wait(250);
}
assert.equal(up, process.env.PP_CHECK_ID, "Isolated server unavailable");
const marker = await fetch(base + "/api/captain/");
assert.equal((await marker.json()).enabled, false);
for (const p of [
  "/",
  "/account/",
  "/lab/",
  "/skills/",
  "/skills/portrait/",
  "/skills/stickers/",
  "/create/",
  "/wallet/",
  "/checkout/",
  "/orders/",
  "/pay/",
  "/admin/",
  "/boxes/",
  "/gallery/",
  "/studio/",
]) {
  const res = await fetch(base + p);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /PixelPup/);
}
console.log("✓ Next SSR · 15 pages, AI chat disabled");
let cookie = "", scope = "buyer";
async function post(op, data = {}, status = 200) {
  const r = await fetch(base + "/api/system/", {
    method: "POST",
    body: JSON.stringify({ op, data, scope }),
    headers: { Origin: base, Cookie: cookie, "Content-type": "application/json" },
  });
  const result = await r.json();
  assert.equal(r.status, status, op + " " + (result.error || "unexpected status"));
  if (r.headers.has("set-cookie")) {
    const v = r.headers.get("set-cookie");
    assert.match(v, /HttpOnly/i);
    assert.match(v, /SameSite=Strict/i);
    cookie = v.split(";")[0];
  }
  return result.result;
}
const check = await fetch(base + "/api/system/", {
  method: "POST",
  headers: { Origin: "http://example.test", "Content-type": "application/json" },
  body: '{"op":"me"}',
});
assert.equal(check.status, 403);
await post("money.history", {}, 401);
const offers = await post("public.skills");
assert.equal(offers.length, 2);
await post("public.visit", { area: "gallery" });
const c = await post("auth.request", { email: "case-" + randomUUID().slice(0, 8) + "@example.test" });
await post("auth.verify", { challenge: c.challenge, code: c.inbox });
const { id: petId } = await post("pet.save", { name: "Onyx", details: { traits: "Black & tan" } });
const image =
  "data:image/webp;base64," + fs.readFileSync("public/gallery-art/onyx-poster.webp").toString("base64");
const source = await post("photo.add", { image, petId, consent: true });
assert.equal((await fetch(base + "/api/asset/?id=" + source.previewId, { headers: { cookie } })).status, 200);
console.log("✓ Session, same origin, private photo upload & download");
const baseJob = {
  petId,
  sourceId: source.id,
  style: "club",
  kind: "portrait",
  title: "Night out",
  engine: "local",
  confirmed: true,
  mode: "trial",
  price: 0,
  version: 1,
};
const card = await post("creative.save", baseJob);
const job = await post("creative.start", {
  ...baseJob,
  projectId: card.id,
  rev: card.rev,
  key: randomUUID(),
});
let ready;
for (let i = 0; i < 35; i++) {
  await wait(800);
  ready = (await post("creative.list")).jobs.find((j) => j.id === job.id);
  if (ready?.status === "done") break;
}
assert.equal(ready?.status, "done");
const body = {
  pet: petId,
  tier: "core",
  main: ready.art_id,
  color: "coral",
  note: "A star is born.",
  items: {},
  faces: {},
};
const draft = await post("commerce.save", { body });
if(fault) {
  await restart("web");
  assert.equal((await post("commerce.open", draft)).body.note, body.note);
}
const proof = await post("commerce.proof", draft);
assert.deepEqual(
  proof.rows.filter((x) => x.error).map((x) => x.error),
  [],
);
const approvals = Object.fromEntries(proof.rows.map((x) => [x.key, x.hash]));
const address = {
  recipient: "Test Recipient",
  street: "12 Fictional St",
  city: "Test City",
  state: "CA",
  zip: "90210",
  country: "US",
};
const quote = await post("commerce.quote", { ...draft, address, approvals });
const sign = () => post("commerce.sign", { quote: quote.id, agree: true });
const order = await sign();
assert.equal((await sign()).id, order.id);
console.log("✓ Worker, trial artwork, " + proof.rows.length + " print proofs, quote, signed order, replay");
const paid = await post("money.pay", { id: order.payment, outcome: "success" });
assert.equal(paid.status, "paid");
if(fault) {
  await takeover((await post("me")).user.id);
  assert.equal((await post("commerce.order", {id:order.id})).id, order.id);
  assert.equal((await sign()).id, order.id);
  assert.equal((await post("money.pay",{id:order.payment,outcome:"success"})).status,"paid");
}
const wallet = await post("money.history");
assert.equal(wallet.available, 6);
await post("creative.unlock", { id: job.id, price: 4, confirmed: true });
const archive = (await post("creative.list")).jobs.find((j) => j.id === job.id).files.archive;
const res = await fetch(base + "/api/asset/?id=" + archive + "&download=1", { headers: { cookie } });
assert.equal(res.status, 200);
assert.equal(Object.keys(unzipSync(new Uint8Array(await res.arrayBuffer()))).length, 3);
assert.equal((await post("money.history")).available, 2);
await post("ops.overview", {}, 403);
const buyerSession = cookie;
cookie = "";
console.log("✓ Box payment, +6 gifted → 4 used → 2 remaining, 3-file ZIP & admin denial");

scope = "staff";
await post("staff.login", await credentials("owner@pixelpup.test"));
assert.match(cookie, /^pp_local_staff_(3021|3023)=/);
const staffSession = cookie;
cookie += "; " + buyerSession;
assert.equal((await post("me")).user.role,"owner");
scope = "buyer";
assert.equal((await post("me")).user.role,"buyer");
await post("ops.overview",{},403);
scope = "staff";
let summary = (await post("ops.overview")).metrics.summary;
assert.equal(+summary.net_boxes, 1);
assert.equal(+summary.gift_used, 1);
assert.equal(+summary.downloaded, 1);
assert.equal(+summary.visits, 1);
assert.equal(+summary.added, 1);
const record = await post("ops.post", {
  type: "home",
  mode: "publish",
  cover: "happy",
  title: "Test edition",
  body: "One new portrait",
  alt: "Captain",
  tier: "core",
});
assert.equal((await post("public.posts"))[0].id, record.id);
await post("ops.post", { id: record.id, revision: 1, mode: "offline" });
assert.equal((await post("public.posts")).length, 0);
const report = await post("ops.impact", { key: "tote", type: "sku" });
assert.equal(report.orders[0].id, order.id);
assert.equal((await post("commerce.adminOrder", { id: order.id })).id, order.id);
await post("money.control", { kind: "box", enabled: false });
await post("staff.logout");
cookie = staffSession;
await post("ops.overview",{},401);
scope = "buyer";
console.log("✓ Owner access, recipe list, segmented metrics, order impact and post removal");

// SC02. Only the physical channel closes. Its paid history must survive, and a new
// buyer must be able to complete a digital purchase without placing a box order.
cookie = buyerSession;
assert.equal((await post("commerce.order", { id: order.id })).id, order.id);
assert.equal((await post("money.history")).available, 2);
await post("auth.logout");
assert.equal((await fetch(base + "/api/asset/?id=" + archive, { headers: { cookie } })).status, 401);
const fresh = await post("auth.request", { email: "art-" + randomUUID().slice(0, 8) + "@example.test" });
await post("auth.verify", { challenge: fresh.challenge, code: fresh.inbox });
await post("commerce.order", { id: order.id }, 404);
const dog = await post("pet.save", { name: "Toffee" });
const raw = await post("photo.add", { image, petId: dog.id, consent: true });
const nextDraft = await post("commerce.save", { body: { ...body, pet: dog.id, main: raw.id } });
const reviewed = await post("commerce.proof", nextDraft);
assert.ok(reviewed.rows.length && reviewed.rows.every((face) => !face.error));
const pendingQuote = await post("commerce.quote", {
  ...nextDraft,
  address,
  approvals: Object.fromEntries(reviewed.rows.map((face) => [face.key, face.hash])),
});
await post("commerce.sign", { quote: pendingQuote.id, agree: true }, 409);
assert.equal((await post("money.history")).payments.length, 0);
const purchaseKey = randomUUID();
const receipt = await post("money.buy", { key: purchaseKey });
assert.equal((await post("money.pay", { id: receipt.id, outcome: "success" })).status, "paid");
if(fault) {
  assert.equal((await post("money.buy",{key:purchaseKey})).id,receipt.id);
  assert.equal((await post("money.pay",{id:receipt.id,outcome:"success"})).status,"paid");
  assert.equal((await post("money.history")).payments.length,1);
  console.log("✓ A1.2 restored draft, order, single box gift and single top-up");
}
assert.equal((await post("money.history")).available, 12);
const stickers = {
  kind: "stickers",
  style: "pop",
  petId: dog.id,
  sourceId: raw.id,
  lines: ["Hey", "Yes", "Again", "Busy", "Napping", "See you"],
};
const saved = await post("creative.save", stickers);
const request = {
  ...stickers,
  projectId: saved.id,
  rev: saved.rev,
  mode: "paid",
  price: 6,
  version: 1,
  key: randomUUID(),
  engine: "local",
  confirmed: true,
};
const pack = await post("creative.start", request);
assert.equal((await post("creative.start", request)).id, pack.id);
let digital;
for (let i = 0; i < 35; i++) {
  await wait(800);
  digital = (await post("creative.list")).jobs.find((j) => j.id === pack.id);
  if (digital?.status === "done") break;
}
assert.equal(digital?.status, "done");
const delivery = await fetch(base + "/api/asset/?id=" + digital.files.archive + "&download=1", {
  headers: { cookie },
});
assert.equal(delivery.status, 200);
assert.equal(Object.keys(unzipSync(new Uint8Array(await delivery.arrayBuffer()))).length, 13);
const finalWallet = await post("money.history");
assert.equal(finalWallet.available, 6);
assert.deepEqual(
  finalWallet.payments.map((p) => p.kind),
  ["credits"],
);
await post("auth.logout");
console.log(
  "✓ SC02 · physical sales off, historical order visible, new box blocked without charge, 12 credits → 13 files + 6 left",
);
