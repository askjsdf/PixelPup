// Both releases use their own source tree and the same throwaway connection.
// No HTTP, production session, external mail or real payment is needed.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { join } from "node:path";
import { register } from "tsx/cjs/api";
import sharp from "sharp";

const require = createRequire(import.meta.url);
register();

export function application(directory) {
  const load = (name) => require(join(directory, "src/server/system", name + ".ts"));
  return {
    db: load("db"), auth: load("identity"), accounts: load("accounts"),
    ledger: load("moneyLedger"), commerce: load("commerce").commerce, gate: load("commerceShared").gate,
  };
}

async function login(app, email) {
  const prompt = await app.auth.challenge(email);
  const result = await app.auth.verify({ challenge: prompt.challenge, code: prompt.inbox });
  assert.equal(result.user.email, email);
  return result;
}

export async function seedLegacy(app) {
  const email = randomUUID() + "@example.test";
  const { session, user } = await login(app, email);
  const pet = await app.db.tx((db) => app.accounts.account(db, "pet.save", { name: "Migration" }, user));
  const sample = await sharp({
    create: { width: 1350, height: 1350, channels: 3, background: "#7b319d" },
  }).png().toBuffer();
  const photo = await app.accounts.photoUpload({
    consent: true, petId: pet.id, image: "data:image/png;base64," + sample.toString("base64"),
  }, user);
  const call = (op, data) => app.commerce("commerce." + op, data, user);
  const body = { pet: pet.id, main: photo.id, tier: "core", color: "coral", note: "Sample", items: {}, faces: {} };
  const draft = await call("save", { body });
  const proof = await call("proof", draft);
  const approvals = Object.fromEntries(proof.rows.map((p) => [p.key, p.hash]));
  const address = { recipient: "Sample", street: "12 Sample St", city: "Test", state: "CA", zip: "90210", country: "US" };
  const q = await call("quote", { ...draft, approvals, address });
  const order = await call("sign", { quote: q.id, agree: true });
  const fileHash = app.db.hash((await app.accounts.personalFile(user, photo.previewId)).bytes);
  await app.db.tx(async (db) => {
    // A synthetic ledger grant keeps this test independent from any gateway.
    await app.ledger.grant(db, user.id, randomUUID(), "manual", 12);
    await app.ledger.reserve(db, user.id, randomUUID(), 4);
    // Advance only this fictional mailbox's cooldown to exercise an immediate second sign-in.
    await db.query("update pp_limits set expires=now()-interval '1 second' where key=$1", ["mail:" + app.db.hash(email)]);
  });
  return { email, userId: user.id, session, photo, fileHash, order };
}

export async function verifyLegacy(app, sample, relogin = false) {
  if (relogin) {
    await app.auth.logout(sample.session);
    assert.equal(await app.auth.who(sample.session), null);
    sample.session = (await login(app, sample.email)).session;
  }
  const user = await app.auth.who(sample.session);
  assert.equal(user?.id, sample.userId);
  const order = await app.commerce("commerce.order", { id: sample.order.id }, user);
  assert.equal(order.stage, "awaiting");
  assert.equal(order.payment, sample.order.payment);
  assert.equal(order.total, 9295);
  assert.equal(order.proofs.length, 7);
  assert.equal(order.signatures.length, 1);
  const bytes = (await app.accounts.personalFile(user, sample.photo.previewId)).bytes;
  assert.equal(app.db.hash(bytes), sample.fileHash);
  await app.db.tx(async (db) => {
    const wallet = await app.ledger.wallet(db, user.id);
    assert.equal(wallet.available, 8);
    assert.equal(wallet.reserved, 4);
    const { doc } = await app.gate(db, order.id);
    const master = doc.files[sample.photo.id];
    assert.equal(master.digest, sample.fileHash);
    assert.equal(app.db.hash(await app.db.readFile(db, user.id, master.file)), master.digest);
  });
}
