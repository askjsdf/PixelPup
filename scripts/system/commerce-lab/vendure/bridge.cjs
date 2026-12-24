// The lab side retains the approved artwork and credits. Only Vendure owns the physical order.
const assert = require("node:assert/strict");
const sharp = require("sharp");
const { strFromU8, unzipSync } = require("fflate");
const { id, tx, notify, readFile } = require("../../../../src/server/system/db.ts");
const { account, photoUpload } = require("../../../../src/server/system/accounts.ts");
const { commerce } = require("../../../../src/server/system/commerce.ts");
const { currentConfig, compatible } = require("../../../../src/server/system/commerceShared.ts");
const { catalog, updateCatalog } = require("../../../../src/server/system/catalog.ts");
const { archive, buildPacks, copyMasters, digest, hash } = require("../../../../src/server/system/commercePrint.ts");
const { workerAddress } = require("../../../../src/server/system/commerceWorker.ts");
const { grant, wallet } = require("../../../../src/server/system/moneyLedger.ts");
const { expand } = require("../contract.ts");

module.exports = async function createProofLab() {
  const user = (role, email = id() + "@example.test") => ({ id: id(), email, role });
  const buyer = user("buyer"), owner = user("owner");
  const factories = ["A", "B"].map((key) => user("factory", workerAddress(key)));
  const pet = await tx(async (db) => {
    for (const u of [buyer, owner, ...factories])
      await db.query("insert into users(id,email,role) values($1,$2,$3)", [u.id, u.email, u.role]);
    await db.query("create table lab_confirmation (proof text primary key, receipt text unique not null)");
    return account(db, "pet.save", { name: "Sample" }, buyer);
  });
  const sample = await sharp({ create: { width: 1350, height: 1350, channels: 3, background: "#77ccdd" } }).png().toBuffer();
  const image = "data:image/png;base64," + sample.toString("base64");
  const photo = await photoUpload({ petId: pet.id, consent: true, image }, buyer);
  const body = { pet: pet.id, main: photo.id, tier: "core", color: "coral", note: "Sample", items: {}, faces: {} };
  const address = { recipient: "Test Buyer", street: "11 Demo Dr", city: "Test", state: "CA", zip: "90210", country: "US" };
  const call = (op, data) => commerce("commerce." + op, data, buyer);
  const proofs = new Map();
  let accountId, customerId;
  async function sign(orderId, signer, agree) {
    assert.equal(signer, accountId, "Only the bound buyer may sign");
    assert.equal(agree, true, "Explicit acceptance is required");
    const d = await call("save", { body });
    const preview = await call("proof", d);
    const approvals = Object.fromEntries(preview.rows.map((r) => [r.key, r.hash]));
    await assert.rejects(call("quote", { ...d, address, approvals: { ...approvals, "card-1.back": "" } }), /every side/);
    const q = await call("quote", { ...d, address, approvals });
    // Standalone acceptance fixture, deliberately no commerce.sign (it would insert a second order).
    const doc = await tx(async (db) => {
      const { rows: [draft] } = await db.query(
        "select * from pp_box_drafts where id=$1 and user_id=$2 and revision=$3", [d.id, buyer.id, q.revision],
      );
      assert.equal(q.user_id, buyer.id);
      assert.ok(q.expires_at.getTime() > Date.now() && q.terms);
      assert.equal(q.amounts.approval, digest([draft.body, draft.proofs]));
      assert.ok(compatible(draft.proofs.config, await currentConfig(db, "core")));
      const files = await copyMasters(db, buyer.id, draft.body, draft.proofs);
      const accepted = {
        design: draft.body, proofs: draft.proofs, amounts: q.amounts, files, address: q.address,
        terms: q.terms, signer, revision: q.revision, quote: q.id,
      };
      expand(accepted);
      return accepted;
    });
    const ref = id();
    proofs.set(ref, { orderId, owner: buyer.id, quote: q.id, doc, digest: digest(doc) });
    return ref;
  }
  async function review(ctx, order, amount) {
    const [line] = order.lines;
    const ref = line?.customFields?.proofRef;
    const proof = proofs.get(ref);
    if (!proof || proof.orderId !== order.id || proof.owner !== buyer.id || ctx.activeUserId !== accountId ||
        proof.doc.signer !== ctx.activeUserId || order.customer?.id !== customerId)
      return "owner";
    if (order.lines.length !== 1 || line.quantity !== 1 || line.productVariant.sku !== "core" ||
        line.unitPrice !== proof.doc.amounts.price || order.currencyCode !== "USD" ||
        order.totalWithTax !== proof.doc.amounts.total || amount !== order.totalWithTax) return "amount";
    const { doc } = proof;
    if (digest(doc) !== proof.digest) return "signature";
    try { expand(doc); } catch { return "faces"; }
    return tx(async (db) => {
      const { rows: [q] } = await db.query(
        "select * from pp_box_quotes where id=$1 and user_id=$2", [proof.quote, buyer.id],
      );
      if (!q || q.expires_at.getTime() <= Date.now()) return "expired";
      if (doc.revision !== q.revision || doc.quote !== q.id || digest(q.amounts) !== digest(doc.amounts) ||
          digest([doc.design, doc.proofs]) !== q.amounts.approval)
        return "quote";
      if (!compatible(doc.proofs.config, await currentConfig(db, "core"))) return "supply";
      return null;
    });
  }
  async function supply(enabled) {
    await tx(async (db) => {
      const { revision, skus } = await catalog(db);
      const item = { ...skus.find((s) => s.key === "tote"), enabled };
      const changed = await updateCatalog(db, owner, { type: "sku", item, revision, confirm: true });
      if (enabled) await updateCatalog(db, owner, {
        type: "box", item: { ...changed.boxes.find((b) => b.tier === "core"), enabled: true },
        revision: changed.revision, confirm: true,
      });
    });
  }
  async function confirm(ref, receipt) {
    const { doc } = proofs.get(ref);
    assert.equal(receipt.state, "Settled");
    assert.equal(receipt.amount, doc.amounts.total);
    return tx(async (db) => {
      const result = await db.query("insert into lab_confirmation values($1,$2) on conflict(proof) do nothing", [ref, receipt.transactionId]);
      if (!result.rowCount) {
        const { rows: [prior] } = await db.query("select receipt from lab_confirmation where proof=$1", [ref]);
        assert.equal(prior.receipt, receipt.transactionId);
        return false;
      }
      await grant(db, buyer.id, receipt.transactionId, "box", doc.amounts.gift);
      await notify(db, buyer.id, "payment", "Simulated Vendure payment: " + ref);
      return true;
    });
  }
  async function packs(ref, assigned = null) {
    const { orderId, doc } = proofs.get(ref);
    const files = await tx(async (db) => {
      assert.equal((await db.query("select * from lab_confirmation where proof=$1", [ref])).rowCount, 1);
      const bundles = await buildPacks(doc, String(orderId), 1, id(), assigned, (key) => readFile(db, buyer.id, key));
      return Promise.all(bundles.map(async (p) => ({
        factory: p.factory, digest: p.digest, key: await archive(db, buyer.id, p.bytes, "application/zip", "sample.zip"),
      })));
    });
    const read = (actor, pack) => tx(async (db) => {
      if (actor.role !== "factory" || actor.email !== workerAddress(pack.factory)) throw Error("Wrong factory");
      const bytes = await readFile(db, buyer.id, pack.key);
      assert.equal(hash(bytes), pack.digest);
      return unzipSync(bytes);
    });
    const faces = [];
    for (const pack of files) {
      const [correct, wrong] = pack.factory === "A" ? factories : [...factories].reverse();
      await assert.rejects(read(wrong, pack), /Wrong factory/);
      await assert.rejects(read(buyer, pack), /Wrong factory/);
      const zip = await read(correct, pack);
      const manifest = strFromU8(zip["SIMULATION.json"]);
      assert.ok(!manifest.includes(buyer.email) && !manifest.includes(address.street));
      for (const face of JSON.parse(manifest).pieces) {
        assert.equal(face.factory, pack.factory);
        assert.equal(hash(Buffer.from(zip[face.piece + "/" + face.side + ".png"])), face.sha256);
        faces.push(face.piece + "." + face.side);
      }
    }
    assert.deepEqual(files.map((p) => p.factory).sort(), assigned ? ["A"] : ["A", "B"]);
    const expected = expand(doc).faces.filter((f) => !assigned || assigned.includes(f.piece));
    assert.deepEqual(faces.sort(), expected.map((f) => f.key).sort());
  }
  return {
    sign, review, supply, confirm, packs, buyer,
    bindShopUser(customer) { accountId = customer.user.id; customerId = customer.id; },
    corrupt(ref, fault) {
      const p = proofs.get(ref);
      if (fault === "expired") return tx((db) => db.query("update pp_box_quotes set expires_at=now() where id=$1", [p.quote]));
      if (fault === "quote") return tx((db) => db.query(
        "update pp_box_quotes set amounts=jsonb_set(amounts,'{total}', '1'::jsonb) where id=$1", [p.quote],
      ));
      if (fault === "faces") {
        p.doc.proofs.rows = p.doc.proofs.rows.filter((r) => r.key !== "card-1.back");
        p.digest = digest(p.doc);
      }
      if (fault === "signature") p.doc.design.note = "Changed after signature";
    },
    shares(ref) {
      const p = proofs.get(ref);
      assert.equal(digest(p.doc), p.digest);
      return expand(p.doc).merchandise;
    },
    async verify(count) {
      await tx(async (db) => {
        assert.equal((await db.query("select id from pp_box_orders")).rowCount, 0);
        assert.equal((await db.query("select proof from lab_confirmation")).rowCount, count);
        assert.equal((await db.query("select id from pp_notifications where kind='payment'")).rowCount, count);
        assert.equal((await wallet(db, buyer.id)).available, 6 * count);
      });
    },
  };
};
