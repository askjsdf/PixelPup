import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { strFromU8, unzipSync } from "fflate";
import sharp from "sharp";
import { catalog, updateCatalog } from "../../../src/server/system/catalog";
import { commerce, commerceFile, commerceTick } from "../../../src/server/system/commerce";
import { type Preview } from "../../../src/server/system/commerceLayout";
import { gate } from "../../../src/server/system/commerceShared";
import { id, putFile, tx, type User } from "../../../src/server/system/db";
import { money, requestRefund, wallet } from "../../../src/server/system/money";
import { sandboxCall } from "../../../src/server/system/moneyProvider";
import { checkpoint, expand, type CoreLine } from "./contract";

test("S1.7 / A1.6 • PixelPup only, no Vendure runtime", async (t) => {
  assert.equal(process.env.PP_TEST, "1");
  assert.match(process.env.PP_DATA_DIR ?? "", /^\/tmp\/pixelpup-commerce-[a-zA-Z0-9]+$/);
  const gateway = spawn(process.execPath, ["--import", "tsx", "scripts/system/money-gateway.ts"], {
    env: { PP_DATA_DIR: process.env.PP_DATA_DIR, PP_MODE: "local", PATH: process.env.PATH, NODE_ENV: "test" },
    stdio: "inherit",
  });
  t.after(async () => {
    if (gateway.exitCode === null && gateway.signalCode === null) {
      gateway.kill("SIGTERM");
      await once(gateway, "exit");
    }
  });
  for (let n = 0; n < 60; n++) {
    if (await sandboxCall("ping").catch(() => false)) break;
    await delay(100);
  }
  assert.ok(await sandboxCall("ping"));
  const user = (role: User["role"], email = id() + "@example.test"): User => ({ role, id: id(), email });
  const owner = user("owner"), buyer = user("buyer"), other = user("buyer"), warehouse = user("warehouse");
  const a = user("factory", "factory@pixelpup.test"), b = user("factory", "factoryb@pixelpup.test");
  const pet = id(), main = id();
  const sample = (size: number) =>
    sharp({ create: { width: size, height: size, channels: 3, background: "#77ccdd" } }).png().toBuffer();
  await tx(async (db) => {
    for (const u of [owner, buyer, other, warehouse, a, b])
      await db.query("insert into users(id,email,role) values($1,$2,$3)", [u.id, u.email, u.role]);
    await db.query("insert into pets(id,user_id,name) values($1,$2,'Sample')", [pet, buyer.id]);
    const file = await putFile(db, buyer.id, await sample(1350), "image/png", "lab.png");
    await db.query(
      "with sample as (insert into assets(id,user_id,pet_id,file_id,kind,printable,label) values($1,$2,$3,$4,'photo',true,'sample') returning id,user_id) insert into pp_consents(id,user_id,purpose,ref,version) select id,user_id,'private-storage',id,'test-fixture' from sample",
      [main, buyer.id, pet, file],
    );
  });
  const call = (op: string, data: object, actor = buyer) => commerce("commerce." + op, data, actor);
  const rows = (sql: string, ...args: string[]) => tx(async (db) => (await db.query(sql, args)).rows);
  const address = { recipient: "Test Buyer", street: "11 Demo Dr", city: "Test", state: "CA", zip: "90210", country: "US" };
  async function place() {
    const body = { pet, main, tier: "core", color: "coral", note: "Sample", items: {}, faces: {} };
    const draft = await call("save", { body });
    const proof = await call("proof", draft);
    const approvals = Object.fromEntries(proof.rows.map((r: Preview) => [r.key, r.hash]));
    await assert.rejects(call("quote", { ...draft, address, approvals: { ...approvals, "card-1.back": "" } }), /every side/);
    const quote = await call("quote", { ...draft, address, approvals });
    await assert.rejects(call("sign", { quote: quote.id, agree: true }, other), /price before signing/);
    const order = await call("sign", { quote: quote.id, agree: true });
    const [sig] = await rows("select id,digest from pp_box_signatures where order_id=$1", order.id);
    const line: CoreLine = { sku: "core", quantity: 1, proofRef: sig.id, cents: quote.amounts.price, currency: "USD" };
    return { order: order.id as string, line, payment: order.payment as string, signature: sig.digest, quote };
  }
  const pay = (payment: string, actor = buyer) => money("money.pay", { id: payment, outcome: "success" }, actor);
  const edit = (key: string, enabled: boolean) => tx(async (db) => {
    const { skus, revision } = await catalog(db);
    const item = { ...skus.find((s) => s.key === key)!, enabled };
    return updateCatalog(db, owner, { type: "sku", item, revision, confirm: true });
  });

  const good = await place();
  const { order, line, payment } = good;
  await t.test("Controlled line, card back, identity, amount and cross-order substitution", async () => {
    const bad = await place();
    const doc = await tx(async (db) => (await gate(db, order)).doc);
    doc.proofs.rows = doc.proofs.rows.filter((p) => p.key !== "card-1.back");
    assert.throws(() => expand(doc), /Incomplete/);
    await assert.rejects(checkpoint(order, line, other), /Unknown order proof/);
    await assert.rejects(checkpoint(order, bad.line, buyer), /Unknown order proof/);
    await assert.rejects(checkpoint(order, { ...line, cents: 1 }, buyer), /Quote mismatch/);
    await assert.rejects(pay(payment, other), /Payment not found/);
    await assert.rejects(call("order", { id: order }, other));
    await checkpoint(bad.order, bad.line, buyer);
    await rows("update pp_box_quotes set expires_at=now()-interval '1 minute' where id=$1", bad.quote.id);
    await assert.rejects(checkpoint(bad.order, bad.line, buyer), /Expired quote/);
    await assert.rejects(pay(bad.payment), /new quote/);
    assert.equal((await rows("select id from money_attempts where payment_id=$1", bad.payment)).length, 0);
  });

  const ready = await checkpoint(order, line, buyer);
  await t.test("One line, six pieces, seven faces, locked quote and repeated notifications", async () => {
    assert.equal(ready.total, 9295);
    assert.equal(ready.pieces.length, 6);
    assert.equal(ready.faces.length, 7);
    assert.equal(ready.merchandise["keychain-1"], 800);
    assert.equal(good.quote.amounts.shares["keychain-1"], 841);
    const authorization = await checkpoint(order, line, buyer);
    const paid = await pay(authorization.payment);
    assert.equal(paid.status, "paid");
    for (let n = 0; n < 2; n++)
      await money("money.fault", { id: paid.attempts[0].id, fault: "replay" }, owner);
    assert.equal((await rows("select id from money_receipts where payment_id=$1 and decision='accepted'", payment)).length, 1);
    assert.equal((await rows("select id from pp_box_events where order_id=$1 and event='paid'", order)).length, 1);
    assert.equal((await rows("select id from pp_notifications where kind='payment' and user_id=$1", buyer.id)).length, 1);
    assert.equal((await rows("select id from money_batches where id=$1", payment)).length, 1);
    assert.equal((await tx((db) => wallet(db, buyer.id))).available, 6);
    assert.equal((await rows("select id from pp_box_jobs where order_id=$1", order)).length, 1);
  });

  const admin = (key: string) => call("adminOrder", { id: key }, owner);
  async function release(key: string) {
    await commerceTick();
    const job = await admin(key);
    assert.equal(job.job.status, "ready", job.job.error);
    for (const face of job.faces) {
      const p = job.proofs.find((r: Preview) => r.key === face.key);
      await call("act", { id: key, run: job.run, action: "inspect", face: p.key, hash: p.hash, confirm: true }, owner);
    }
    await call("act", { id: key, run: job.run, action: "release" }, owner);
    return admin(key);
  }
  await t.test("A and B can only retrieve their own manifest and print files", async () => {
    const job = await release(order);
    assert.deepEqual(job.packs.map((p: { factory: string }) => p.factory).sort(), ["A", "B"]);
    for (const pack of job.packs) {
      const [own, wrong] = pack.factory === "A" ? [a, b] : [b, a];
      await assert.rejects(commerceFile(wrong, pack.id), /different workshop/);
      await assert.rejects(commerceFile(buyer, pack.id));
      const files = unzipSync((await commerceFile(own, pack.id)).bytes);
      const manifest = strFromU8(files["SIMULATION.json"]);
      assert.ok(!manifest.includes(address.street) && !manifest.includes(buyer.email));
      const expected = ready.faces.filter((f) => f.sku.factory === pack.factory).map((f) => f.key).sort();
      const actual = JSON.parse(manifest).pieces.map((face: { piece: string; side: string; factory: string }) => {
        assert.equal(face.factory, pack.factory);
        assert.ok(files[face.piece + "/" + face.side + ".png"]);
        return face.piece + "." + face.side;
      });
      assert.deepEqual(actual.sort(), expected);
    }
  });
  await t.test("Merchandise-only lab refund via the real local ledger, immutable proof and pieces", async () => {
    const before = await admin(order);
    const reason = "A1.6 keychain-1 merchandise only";
    const refund = () => tx((db) => requestRefund(db, payment, ready.merchandise["keychain-1"], reason, line.proofRef + "-keychain-1"));
    const rid = await refund();
    await money("money.decide", { id: rid, outcome: "success", memo: reason }, owner);
    assert.equal(await refund(), rid);
    const after = await admin(order);
    assert.equal(after.money.refunded, 800);
    assert.equal(after.refunds.length, 1);
    assert.deepEqual(after.items, before.items);
    assert.deepEqual(after.amounts, before.amounts);
    assert.deepEqual(after.signatures, before.signatures);
    assert.equal((await rows("select digest from pp_box_signatures where id=$1", line.proofRef))[0].digest, good.signature);
  });

  const times = require("./timing.cjs")("PixelPup");
  const act = (key: string, run: string, action: string, data: object, user = owner) =>
    call("act", { id: key, run, action, ...data }, user);
  async function deliver(key: string, job: Awaited<ReturnType<typeof admin>>, shipment: string) {
    const action = (op: string, data: object, actor = owner) => act(key, job.run, op, data, actor);
    for (const pack of job.packs) await action("accept", { factory: pack.factory, reason: "Sample receipt" });
    for (const item of job.items) {
      await action("finish", item);
      await action("dispatch", item);
      await action("receive", { ...item, confirm: true }, warehouse);
    }
    const image = "data:image/png;base64," + (await sample(150)).toString("base64");
    await action("qc", { weight: 1000, x: 32, y: 18, z: 22, image, seal: "Sample" }, warehouse);
    const label = {
      addressVersion: job.addressVersion, carrier: "TEST", tracking: shipment + "-" + key,
      confirm: true, reason: "Lab",
    };
    await action("label", label, warehouse);
    await action("pickup", label);
    await action("delivered", label);
  }
  for (let round = 1; round <= 3; round++) {
    await t.test("Stop, republish, look up, refund and redeliver one tote • round " + round, async () => {
      const measure = times.round();
      const stopped = await place();
      const check = () => checkpoint(stopped.order, stopped.line, buyer);
      await check();
      await measure("stop", async () => {
        await edit("tote", false);
        await assert.rejects(check(), /print settings changed/);
        await assert.rejects(pay(stopped.payment), /new quote/);
        assert.equal((await rows("select id from money_attempts where payment_id=$1", stopped.payment)).length, 0);
      });
      await measure("publish", async () => {
        await edit("tote", true);
        await tx(async (db) => {
          const { revision, boxes } = await catalog(db);
          const item = { ...boxes.find((box) => box.tier === "core")!, enabled: true };
          await updateCatalog(db, owner, { type: "box", revision, item, confirm: true });
        });
        assert.ok((await tx((db) => catalog(db))).boxes.find((box) => box.tier === "core")!.enabled);
      });
      await assert.rejects(check(), /print settings changed/);
      const next = await place();
      const key = next.order;
      await checkpoint(key, next.line, buyer);
      assert.equal((await pay((await checkpoint(key, next.line, buyer)).payment)).status, "paid");
      const job = await release(key);
      await deliver(key, job, "FIRST");
      const ask = (kind: string, piece: string) =>
        call("service", { id: key, kind, piece, issue: "damage", reason: "Sample aftercare" });
      const approve = { decision: "approve", reason: "Confirmed" };
      await measure("lookup", async () => {
        const match = await admin(key);
        assert.equal(match.stage, "delivered");
        assert.equal(match.total, 9295);
        assert.equal(match.signatures[0].id, next.line.proofRef);
      });
      await measure("refund", async () => {
        await act(key, job.run, "resolve", { ...approve, ticket: (await ask("refund", "keychain-1")).id });
        const service = (await call("order", { id: key })).ticket;
        await money("money.decide", { id: service.refund, memo: "Approved", outcome: "success" }, owner);
        await commerceTick();
        const after = await admin(key);
        assert.equal(after.money.refunded, 841);
        assert.deepEqual(after.signatures, job.signatures);
        assert.deepEqual(after.items, job.items);
      });
      const balance = await tx((db) => wallet(db, buyer.id));
      await measure("reissue", async () => {
        await act(key, job.run, "resolve", {
          ...approve, ticket: (await ask("replace", "tote-1")).id, cost: 350, party: "Workshop",
        });
        const replacement = await release(key);
        assert.deepEqual(replacement.items.map((item: { piece: string }) => item.piece), ["tote-1"]);
        assert.deepEqual(replacement.packs.map((p: { factory: string }) => p.factory), ["A"]);
        await deliver(key, replacement, "SECOND");
        const delivered = await admin(key);
        assert.equal(delivered.stage, "delivered");
        assert.equal(delivered.tracking.length, 2);
        assert.ok(delivered.tracking[1].replacement);
        assert.deepEqual(delivered.signatures, job.signatures);
        assert.deepEqual(await tx((db) => wallet(db, buyer.id)), balance);
      });
    });
  }
  times.report();
});
