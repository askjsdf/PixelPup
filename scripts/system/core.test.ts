import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { tx, id, root, putFile, type User } from "../../src/server/system/db";
import { account, photoUpload, personalFile } from "../../src/server/system/accounts";
import { staffLogin } from "../../src/server/system/staff";
import { credentials } from "./staff-fixture.mjs";
import { verify, challenge, logout, who, acceptLocal } from "../../src/server/system/identity";
import { catalog, updateCatalog } from "../../src/server/system/catalog";
import { mailTick } from "../../src/server/system/queue";
import { ops, posts, publicPreview } from "../../src/server/system/ops";
assert.equal(process.env.PP_TEST, "1");
const call = (op: string, d: any, u: User) => tx((db) => account(db, op, d, u));
const admin = (op: string, d: any, u: User) => tx((db) => ops(db, op, d, u));
async function signed(email: string) {
  if (email.endsWith("@pixelpup.test")) return staffLogin(await credentials(email));
  const c = await challenge(email);
  return verify({
    ...c,
    code: c.inbox,
  });
}
test("M0/M1/M6 local boundary, identity, ownership & release", async (t) => {
  await t.test("reject foreign host, origins, real email and staff without second factor", async () => {
    assert.throws(() => acceptLocal("example.org"));
    assert.throws(() => acceptLocal("localhost:3020", "http://localhost:3021", true));
    assert.throws(() => acceptLocal("localhost:3020", undefined, true));
    await assert.rejects(challenge("example@example.org"));
    await assert.rejects(challenge("operator@pixelpup.test"));
    await assert.rejects(staffLogin({ email:"operator@pixelpup.test", password:"invalid" }));
  });
  await t.test("US01 resend, lockout, one use, expiration, logout and independent addresses", async () => {
    const email = "luna+new@example.test",
      c = await challenge(email);
    await assert.rejects(challenge(email));
    for (let i = 0; i < 5; i++) await assert.rejects(verify({ ...c, code: "000000" }));
    await assert.rejects(verify({ ...c, code: c.inbox }));
    await tx((db) => db.query("delete from pp_limits"));
    const c2 = await challenge(email);
    await tx((db) => db.query("delete from pp_limits"));
    const c3 = await challenge(email);
    await assert.rejects(verify({ ...c2, code: c2.inbox }));
    const s = await verify({ ...c3, code: c3.inbox });
    await assert.rejects(verify({ ...c3, code: c3.inbox }));
    assert.equal((await who(s.session))?.email, email);
    await logout(s.session);
    assert.equal(await who(s.session), null);
    const dead = await challenge("expired@demo.test");
    await tx((db) => db.query("update challenges set expires=now() where id=$1", [dead.challenge]));
    await assert.rejects(verify({ ...dead, code: dead.inbox }));
  });
  const u = (await signed(" Luna@example.test ")).user,
    v = (await signed("nova@example.test")).user;
  const owner = (await signed("owner@pixelpup.test")).user;
  const pet: any = await call("pet.save", { name: "Luna" }, u);
  const photo = "data:image/webp;base64," + readFileSync("public/captain/ball.webp").toString("base64");
  const upload = { petId: pet.id, consent: true, image: photo };
  const a = await photoUpload(upload, u);
  await t.test("E06/E12 collisions, archives and cross-account rejection", async () => {
    assert.notEqual(((await call("pet.save", { name: "Luna" }, u)) as any).id, pet.id);
    await call("pet.save", { ...pet, name: "Lulu" }, u);
    await assert.rejects(call("pet.save", { ...pet, name: "Lost" }, u));
    await assert.rejects(call("pet.archive", { ...pet, archived: true }, v));
    await assert.rejects(photoUpload(upload, v));
    await assert.rejects(photoUpload({ ...upload, consent: false }, u));
    await assert.rejects(photoUpload({ ...upload, image: "data:image/png;base64,AAAA" }, u));
    assert.equal((await personalFile(u, a.previewId)).mime, "image/jpeg");
    await assert.rejects(personalFile(v, a.previewId));
    await assert.rejects(personalFile(owner, a.previewId));
    await call("pet.archive", { ...pet, archived: true }, u);
    await assert.rejects(photoUpload(upload, u));
    await call("pet.archive", { ...pet, archived: false }, u);
  });
  await t.test("AD05 paused supply and optimistic version control", async () => {
    const c = await tx((db) => catalog(db));
    const input = {
      type: "sku",
      item: { ...c.skus.find((s) => s.key === "bandana"), enabled: false },
      revision: c.revision,
      confirm: true,
    };
    await assert.rejects(tx((db) => updateCatalog(db, u, input)));
    const paused = await tx((db) => updateCatalog(db, owner, input));
    assert.deepEqual(
      paused.boxes.map((b) => b.enabled),
      [false, true, false],
    );
    await assert.rejects(tx((db) => updateCatalog(db, owner, input)));
    const restored = await tx((db) =>
      updateCatalog(db, owner, {
        ...input,
        revision: paused.revision,
        item: { ...input.item, enabled: true },
      }),
    );
    assert.deepEqual(
      restored.boxes.map((b) => b.enabled),
      [false, true, false],
    );
    await admin("ops.impact", { type: "sku", key: "bandana" }, owner);
  });
  await t.test("E11 gallery-only, draft, publish, revocation and existing buyer access", async () => {
    const data = await personalFile(u, a.previewId);
    const art = id();
    await tx(async (db) => {
      const file = await putFile(db, u.id, data.bytes, data.mime, "art.jpg");
      await db.query(
        "insert into assets(id,user_id,pet_id,file_id,kind,label,details) values($1,$2,$3,$4,'art','Art',$5)",
        [art, u.id, pet.id, file, { previewId: a.previewId }],
      );
    });
    const grant: any = await call("account.grant", { id: art, confirm: true }, u);
    const entry = {
      title: "Luna",
      body: "A good dog",
      alt: "Luna portrait",
      grant: grant.id,
      type: "gallery",
      mode: "draft",
    };
    await assert.rejects(admin("ops.post", { ...entry, type: "home" }, owner));
    const draft: any = await admin("ops.post", entry, owner);
    assert.equal((await tx(posts)).length, 0);
    await admin("ops.post", { ...entry, ...draft, mode: "publish", revision: 1 }, owner);
    assert.equal((await tx(posts)).length, 1);
    assert.ok((await tx((db) => publicPreview(db, draft.id))).length > 0);
    await call("account.revoke", { id: grant.id }, u);
    assert.equal((await tx(posts)).length, 0);
    await assert.rejects(tx((db) => publicPreview(db, draft.id)));
    await personalFile(u, a.previewId);
    await call("asset.delete", { id: a.id, confirm: true }, u);
    await assert.rejects(personalFile(u, a.previewId));
  });
  await t.test("AD02 support inbox, role separation and exactly one mail per event", async () => {
    const ticket: any = await call("support.open", { body: "Can't finish" }, v);
    await assert.rejects(admin("ops.overview", {}, u));
    await admin("ops.respond", { ...ticket, reply: "Fixed", minutes: 5, status: "closed" }, owner);
    const overview: any = await admin("ops.overview", { query: ticket.id }, owner);
    assert.ok(overview.find.length);
    assert.equal(((await admin("ops.content", {}, owner)) as any).list.length, 1);
    await mailTick();
    await mailTick();
    assert.equal(
      (await tx((db) => db.query("select count(*) from pp_mail where user_id=$1", [v.id]))).rows[0].count,
      "2",
    );
  });
});
import { purgeTick } from "../../src/server/system/privacy";
import { systemGuide } from "../../src/lib/systemGuide";
import { existsSync } from "node:fs";
test("M1/M6 • end-to-end access changes and operations evidence", async (t) => {
  const a = (await signed("iris@example.test")).user;
  const ownerRow = (await tx((db) => db.query("select id,role,email from users where role='owner'"))).rows[0];
  const operator = (await signed("operator@pixelpup.test")).user;
  const factoryA = (await signed("factory@pixelpup.test")).user;
  const factoryB = (await signed("factoryb@pixelpup.test")).user;
  await t.test("M0 / US04 • transaction rollback erases only its new private copies", async () => {
    const payload = Buffer.from("test-only artwork");
    const pathOf = (key: string) => join(root, "objects", key.slice(0, 2), key);
    const write = (db: import("../../src/server/system/db").DB) =>
      putFile(db, a.id, payload, "application/octet-stream", "reserved-print-master");
    const retained = await tx(write);
    const created: string[] = [];
    await assert.rejects(
      tx(async (db) => {
        created.push(...(await Promise.all([write(db), write(db)])));
        assert.ok(created.every((ref) => existsSync(pathOf(ref))));
        throw new Error("Simulate a failed final order check");
      }),
      /failed final order check/,
    );
    assert.equal(created.length, 2);
    assert.ok(created.every((ref) => !existsSync(pathOf(ref))));
    const rows = await tx((db) =>
      db.query("select id from files where id=any($1::text[])", [[retained, ...created]]),
    );
    assert.deepEqual(rows.rows, [{ id: retained }]);
    assert.deepEqual(readFileSync(pathOf(retained)), payload);
  });
  await t.test("SC04 • roles, account separation and publishing privileges", async () => {
    assert.notEqual(factoryA.id, factoryB.id);
    assert.equal(factoryB.role, "factory");
    await assert.rejects(admin("ops.overview", {}, factoryB));
    await assert.rejects(admin("ops.impact", { key: "core" }, operator));
    const draft: any = await admin(
      "ops.post",
      { type: "gallery", mode: "draft", title: "A", body: "B" },
      operator,
    );
    const publish = { id: draft.id, type: "gallery", mode: "publish", title: "A", body: "B", revision: 1 };
    await assert.rejects(admin("ops.post", publish, operator));
    await admin("ops.post", publish, ownerRow);
    await assert.rejects(admin("ops.post", publish, ownerRow));
    await admin("ops.post", { ...publish, mode: "offline", revision: 2 }, ownerRow);
  });
  await t.test("US02 • two dogs with the same name, two sessions, one rename and an archive", async () => {
    const p: any = await call("pet.save", { name: "Ace" }, a),
      q: any = await call("pet.save", { name: "Ace" }, a);
    await tx((db) => db.query("delete from pp_limits"));
    const other = (await signed("iris@example.test")).user;
    assert.equal(other.id, a.id);
    await call("pet.save", { ...p, name: "Aces" }, other);
    const state: any = await call("me", {}, a);
    assert.equal(state.pets.find((x: any) => x.id === q.id).name, "Ace");
    assert.equal(state.pets.find((x: any) => x.id === p.id).name, "Aces");
    await call("pet.archive", { id: p.id, archived: true }, a);
    const updated: any = await call("me", {}, other);
    assert.deepEqual(
      updated.pets.filter((x: any) => !x.archived).map((x: any) => x.id),
      [q.id],
    );
  });
  await t.test("US04 • active file erasure, denial when removed, repeated worker delivery", async () => {
    const me: any = await call("me", {}, a);
    const photo =
      "data:image/webp;base64," + readFileSync("public/gallery-art/otto-photo.webp").toString("base64");
    const item = await photoUpload({ petId: me.pets[0].id, image: photo, consent: true }, a);
    const f = join(root, "objects", item.previewId.slice(0, 2), item.previewId);
    assert.ok(existsSync(f));
    await assert.rejects(call("asset.impact", { id: item.id }, ownerRow));
    const scope: any = await call("asset.impact", { id: item.id }, a);
    assert.equal(scope.orders.length, 0);
    await call("asset.delete", { id: item.id, confirm: true }, a);
    await assert.rejects(personalFile(a, item.previewId));
    await purgeTick();
    assert.equal(existsSync(f), false);
    assert.equal(await purgeTick(), 0);
    assert.equal(((await call("me", {}, a)) as any).tickets[0].status, "closed");
  });
  await t.test("AD02 • combine duplicate requests, follow-up timer, return and reply", async () => {
    const message = { body: "Gift note review", ref: "SAMPLE" };
    const t: any = await call("support.open", message, a);
    assert.equal(((await call("support.open", message, a)) as any).id, t.id);
    assert.equal(((await call("support.open", message, a)) as any).id, t.id);
    const status = ((await call("me", {}, a)) as any).tickets.find((x: any) => x.id === t.id);
    assert.equal(status.occurrences, 3);
    await assert.rejects(
      admin("ops.respond", { id: t.id, status: "waiting", reply: "More details?" }, operator),
    );
    await admin(
      "ops.respond",
      {
        id: t.id,
        status: "waiting",
        reply: "More details?",
        minutes: 4,
        followup: new Date(Date.now() + 3600000),
      },
      operator,
    );
    await assert.rejects(call("support.reply", { id: t.id, body: "Not mine" }, factoryB));
    await call("support.reply", { id: t.id, body: "Back side only" }, a);
    const view: any = await admin("ops.overview", { query: t.id }, operator);
    assert.equal(view.tickets.find((r: any) => r.id === t.id).status, "open");
    assert.deepEqual(
      view.threads[t.id].map((r: any) => r.author),
      ["staff", "buyer"],
    );
    assert.equal(((await call("me", {}, factoryB)) as any).threads[t.id], undefined);
    await admin("ops.respond", { id: t.id, status: "closed", reply: "Checked", minutes: 2 }, operator);
    await assert.rejects(call("support.reply", { id: t.id, body: "Old case" }, a));
  });
  await t.test(
    "SH04 • guide routes private requests without exposing stored data or quoting stale prices",
    () => {
      assert.equal(systemGuide("unknown", "我的包裹在哪", true)?.link?.href, "/orders/");
      assert.equal(systemGuide("order", "When will my package arrive?", false)?.link?.href, "/orders/");
      assert.equal(systemGuide("order", "refund", false)?.link?.href, "/account/#support");
      assert.equal(systemGuide("unknown", "制作表情包", true)?.link?.href, "/skills/");
      assert.equal(systemGuide("core", "price", false)?.link?.href, "/boxes/");
    },
  );
});
