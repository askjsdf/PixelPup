import { test } from "node:test";
import { verifyStaffExport } from "./staff-export";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { unzipSync, strFromU8 } from "fflate";
import sharp from "sharp";
import { tx, id, putFile, type User } from "../../src/server/system/db";
import { creative, creativeTick } from "../../src/server/system/creative";
import { mailTick } from "../../src/server/system/queue";
import {
  bindings,
  artwork,
  boxChange,
  facesOf,
  versions,
  type Preset,
  type Design,
} from "../../src/server/system/commerceLayout";
import { catalog, updateCatalog } from "../../src/server/system/catalog";
import { money, wallet } from "../../src/server/system/money";
import { sandboxCall } from "../../src/server/system/moneyProvider";
import { commerce, commerceTick, commerceFile, canPayBox } from "../../src/server/system/commerce";
import { hash } from "../../src/server/system/commercePrint";

test("M4/M5 • proof, payment, release, custody, tracking and aftercare", async (t) => {
  assert.equal(process.env.PP_TEST, "1");
  const channel = spawn(process.execPath, ["--import", "tsx", "scripts/system/money-gateway.ts"], {
    stdio: "inherit",
    env: { NODE_ENV: "test", PP_MODE: "local", PP_DATA_DIR: process.env.PP_DATA_DIR, PATH: process.env.PATH },
  });
  t.after(async () => {
    if (channel.exitCode === null) {
      channel.kill("SIGTERM");
      await once(channel, "exit");
    }
  });
  for (let n = 0; n < 80; n++) {
    if (await sandboxCall("ping").catch(() => false)) break;
    await delay(100);
  }
  const user = (role: User["role"]): User => ({ id: id(), email: id() + "@example.test", role });
  const owner = user("owner"),
    buyer = user("buyer"),
    other = user("buyer"),
    factory = user("factory"),
    warehouse = user("warehouse");
  factory.email = "factory@pixelpup.test";
  const pet = id(),
    main = id(),
    alt = id(),
    small = id();
  const sample = (size: number, background: string) =>
    sharp({ create: { width: size, height: size, channels: 3, background } })
      .png()
      .toBuffer();
  const packagePhoto = "data:image/png;base64," + (await sample(150, "#aabbcc")).toString("base64");
  await tx(async (db) => {
    for (const u of [owner, buyer, other, factory, warehouse])
      await db.query("insert into users(id,email,role) values($1,$2,$3) on conflict do nothing", [
        u.id,
        u.email,
        u.role,
      ]);
    await db.query("insert into pets(id,user_id,name) values($1,$2,'Sam')", [pet, buyer.id]);
    for (const a of [main, alt, small]) {
      const bytes = await sample(a === small ? 490 : 1350, a === alt ? "#11888a" : "#e54a36");
      const f = await putFile(db, buyer.id, bytes, "image/png", "fiction.png");
      await db.query(
        "with sample as (insert into assets(id,user_id,pet_id,file_id,kind,printable,label) values($1,$2,$3,$4,'photo',true,'demo') returning id,user_id) insert into pp_consents(id,user_id,purpose,ref,version) select id,user_id,'private-storage',id,'test-fixture' from sample",
        [a, buyer.id, pet, f],
      );
    }
  });
  const call = (op: string, p: any = {}, actor = buyer) => commerce("commerce." + op, p, actor);
  const addr = {
    recipient: "Test Recipient",
    street: "12 Fictional St",
    city: "Test City",
    state: "CA",
    zip: "90210",
    country: "US",
  };
  const body = {
    pet,
    tier: "core",
    main,
    color: "coral",
    note: "Your first birthday.",
    items: { "tote-1": alt },
    faces: {},
  };
  async function place(design: any = body, replace?: string) {
    const d = await call("save", { body: design });
    const proof = await call("proof", d);
    const approvals = Object.fromEntries(proof.rows.map((x: any) => [x.key, x.hash]));
    assert.deepEqual(
      proof.rows.filter((x: any) => x.error).map((x: any) => [x.key, x.error]),
      [],
    );
    const q = await call("quote", { ...d, address: addr, approvals, replace });
    const sign = () => call("sign", { quote: q.id, agree: true });
    const o = await sign();
    assert.deepEqual(await sign(), o);
    return { ...o, q };
  }
  const paid = async (o: any) => {
    const result = await money("money.pay", { id: o.payment, outcome: "success" }, buyer);
    assert.equal(result.status, "paid");
    await commerceTick();
  };
  const admin = (o: any) => call("adminOrder", { id: o.id }, owner);
  const me = (o: any) => call("order", { id: o.id });
  const act = (o: any, action: string, p: any = {}, actor = owner) =>
    call("act", { id: o.id, run: o.run, action, ...p }, actor);
  const ask = (o: any, kind: string, p: any = {}) =>
    call("service", { id: o.id, kind, reason: "Please review", ...p });
  async function release(order: any) {
    const o = await admin(order);
    assert.equal(o.job?.status, "ready", o.job?.error);
    await assert.rejects(act(o, "release"));
    for (const f of o.faces) {
      await act(o, "inspect", {
        face: f.key,
        hash: o.proofs.find((r: any) => r.key === f.key).hash,
        confirm: true,
      });
    }
    await act(o, "release");
    return admin(order);
  }
  async function ship(order: any, track: string) {
    const o = await admin(order);
    for (const pack of o.packs)
      await act(o, "accept", { factory: pack.factory, reason: "Ticket " + pack.factory });
    for (const x of o.items) {
      await act(o, "finish", x);
      await act(o, "dispatch", x);
      await assert.rejects(act(o, "receive", { ...x, confirm: true, code: id() }, warehouse));
      await act(o, "receive", { ...x, confirm: true }, warehouse);
      await assert.rejects(act(o, "receive", { ...x, confirm: true }, warehouse));
    }
    const pkg = { weight: 1000, x: 32, y: 18, z: 22, image: packagePhoto, seal: "simulation v1" };
    await assert.rejects(act(o, "qc", { ...pkg, weight: 9000 }, warehouse));
    await act(o, "qc", pkg, warehouse);
    const label = {
      addressVersion: o.addressVersion,
      carrier: "TEST",
      tracking: track + "-" + o.id,
      confirm: true,
      reason: "Recorded",
    };
    await act(o, "label", label, warehouse);
    assert.equal((await me(o)).stage, "labelled");
    await act(o, "pickup", label);
    await act(o, "pickup", label);
    assert.equal(
      (await me(o)).events.filter((e: any) => e.label.includes("picked up")).length,
      track === "FIRST" ? 1 : 2,
    );
    await act(o, "delivered", label);
    await act(o, "transit", label);
    assert.equal((await me(o)).stage, "delivered");
  }
  await t.test(
    "M4 • source ownership, version conflicts, blocked art, all sides, US delivery and three tiers",
    async () => {
      await assert.rejects(call("save", { body }, other));
      const initial = await call("save", { body });
      const d = await call("save", { ...initial, body });
      await assert.rejects(call("save", { ...initial, body }));
      const proof = await call("proof", d);
      assert.equal(proof.rows.find((r: any) => r.key === "tote-1.front").asset, alt);
      const approvals = Object.fromEntries(proof.rows.map((x: any) => [x.key, x.hash]));
      await assert.rejects(call("quote", { ...d, address: { ...addr, state: "HI" }, approvals }));
      await assert.rejects(
        call("quote", { ...d, address: addr, approvals: { ...approvals, "card-1.back": "" } }),
      );
      const fail = await call("save", { body: { ...body, main: small, tier: "deluxe" } });
      const blocked = await call("proof", fail);
      assert.ok(blocked.rows.find((r: any) => r.key === "blanket-1.front").error);
      await assert.rejects(call("quote", { ...fail, address: addr, approvals }));
      for (const tier of ["memorial", "deluxe"]) {
        const o = await place({ ...body, tier });
        assert.equal(o.q.amounts.price, tier === "memorial" ? 8900 : 11900);
        await ask(o, "cancel");
        assert.equal((await me(o)).stage, "cancelled");
        assert.equal(await tx((db) => canPayBox(db, o.id)), false);
      }
    },
  );
  await t.test(
    "M5 • E03/E04/E09/E10, isolated workshops, actual checksum ZIP, warehouse rejects crossed version, one-piece reprint and refund",
    async () => {
      const o = await place();
      assert.equal(o.q.amounts.total, 9295);
      const copy = await call("save", {
        id: o.q.draft,
        revision: o.q.revision,
        body: { ...body, note: "Alternate copy" },
      });
      assert.notEqual(copy.id, o.q.draft);
      assert.equal((await call("open", { id: o.q.draft })).body.note, body.note);
      assert.equal(
        Object.values<number>(o.q.amounts.shares).reduce((a, b) => a + b),
        8300,
      );
      await assert.rejects(call("order", { id: o.id }, other));
      await assert.rejects(call("adminOrder", { id: o.id }, buyer));
      await paid(o);
      assert.equal((await tx((db) => wallet(db, buyer.id))).available, 6);
      const jobs = await release(o);
      assert.equal(jobs.packs.length, 2);
      for (const pack of jobs.packs) {
        await assert.rejects(commerceFile(buyer, pack.id));
        if (pack.factory === "B") await assert.rejects(commerceFile(factory, pack.id));
        const download = await commerceFile(pack.factory === "A" ? factory : owner, pack.id);
        assert.equal(hash(download.bytes), pack.digest);
        if (pack.factory === "A") await verifyStaffExport(pack.id, download.bytes);
        const zip = unzipSync(download.bytes);
        const content = strFromU8(zip["SIMULATION.json"]);
        assert.ok(
          !content.includes(addr.street) && !content.includes(buyer.email) && !content.includes(body.note),
        );
        const manifest = JSON.parse(content);
        assert.ok(manifest.pieces.every((f: any) => f.factory === pack.factory));
        for (const face of manifest.pieces) {
          const file = Buffer.from(zip[face.piece + "/" + face.side + ".png"]);
          const info = await sharp(file).metadata();
          assert.equal(hash(file), face.sha256);
          assert.deepEqual([info.width, info.height], face.pixels);
        }
      }
      await ship(o, "FIRST");
      const ticket = await ask(o, "replace", { piece: "keychain-1", issue: "damage" });
      await act(jobs, "resolve", {
        ticket: ticket.id,
        decision: "approve",
        reason: "Approved",
        cost: 350,
        party: "Workshop",
      });
      await commerceTick();
      const repeat = await release(o);
      assert.deepEqual(
        repeat.items.map((i: any) => i.piece),
        ["keychain-1"],
      );
      // A failed notification is retried by the mail queue, never by replaying production.
      const mail = await tx(
        async (db) =>
          (
            await db.query(
              "select id from pp_queue where body->>'link'=$1 and done is null order by available desc limit 1",
              ["/orders/?id=" + o.id],
            )
          ).rows[0],
      );
      assert.ok(mail);
      await tx((db) =>
        db.query("update pp_queue set attempts=1,failed='simulated delivery failure' where id=$1", [mail.id]),
      );
      for (let i = 0; i < 20 && (await mailTick()) > 0; i++) {}
      assert.equal((await tx((db) => db.query("select id from pp_mail where id=$1", [mail.id]))).rowCount, 1);
      assert.equal(
        (await tx((db) => db.query("select id from pp_box_jobs where order_id=$1", [o.id]))).rowCount,
        2,
      );
      await ship(o, "SECOND");
      assert.equal((await me(o)).tracking.length, 2);
      assert.equal((await tx((db) => wallet(db, buyer.id))).available, 6);
      const claim = await ask(o, "refund", { piece: "sticker-1", issue: "damage" });
      await act(repeat, "resolve", { ticket: claim.id, decision: "approve", reason: "Approved" });
      const service = (await me(o)).ticket;
      assert.equal(service.status, "refund");
      await money("money.decide", { id: service.refund, memo: "Clip confirmed", outcome: "success" }, owner);
      await commerceTick();
      assert.equal((await me(o)).money.refunded, o.q.amounts.shares["sticker-1"]);
      assert.equal((await me(o)).cases[0].status, "closed");
      const signed = (await me(o)).signatures[0];
      const job = await creative(
        "creative.start",
        {
          key: id(),
          kind: "stickers",
          mode: "paid",
          price: 6,
          version: 1,
          petId: pet,
          sourceId: main,
          lines: ["Hello", "Treats", "Yes", "Again", "Napping", "Bye"],
          style: "club",
          confirmed: true,
          engine: "local",
        },
        buyer,
      );
      await creativeTick();
      const stickers = (await creative("creative.list", {}, buyer)).jobs.find((x: any) => x.id === job.id);
      assert.equal(stickers.status, "done");
      assert.ok(stickers.files.archive);
      assert.equal((await tx((db) => wallet(db, buyer.id))).available, 0);
      assert.equal((await me(o)).signatures[0].digest, signed.digest);
    },
  );
  await t.test(
    "E13 • memorial and deluxe signed, paid, printed, both factories, piece checks and delivery",
    async () => {
      for (const tier of ["memorial", "deluxe"]) {
        const memorial = tier === "memorial";
        const o = await place({
          ...body,
          tier,
          items: { ...body.items, ...(memorial ? {} : { "blanket-1": alt }) },
        });
        await paid(o);
        const jobs = await release(o);
        assert.equal(jobs.packs.length, 2);
        assert.equal(jobs.total, memorial ? 10295 : 13295);
        assert.equal(jobs.items.length, memorial ? 6 : 7);
        assert.ok(jobs.items.some((x: any) => x.key === (memorial ? "suncatcher" : "blanket")));
        assert.equal(
          jobs.items.some((x: any) => x.key === "bandana"),
          !memorial,
        );
        if (!memorial) assert.equal(jobs.proofs.find((x: any) => x.key === "blanket-1.front").asset, alt);
        for (const pack of jobs.packs) {
          const zip = unzipSync((await commerceFile(owner, pack.id)).bytes);
          const manifest = JSON.parse(strFromU8(zip["SIMULATION.json"]));
          assert.equal(
            manifest.pieces.length,
            jobs.faces.filter((x: any) => x.sku.factory === pack.factory).length,
          );
          if (memorial && pack.factory === "B") assert.ok(zip["suncatcher-1/front-white.svg"]);
          if (!memorial && pack.factory === "A") assert.ok(zip["blanket-1/front.png"]);
        }
        await ship(o, "FIRST");
        assert.equal((await me(o)).money.status, "paid");
      }
    },
  );
  await t.test(
    "E13 • a stopped item blocks affected boxes only; changed retail prices honor valid quotes",
    async () => {
      const a = await place({ ...body, tier: "deluxe" }),
        b = await place();
      const before = await tx((db) => catalog(db));
      const edit = (type: string, item: any) =>
        tx(async (db) =>
          updateCatalog(db, owner, { revision: (await catalog(db)).revision, type, item, confirm: true }),
        );
      const blanket = before.skus.find((s) => s.key === "blanket")!,
        core = before.boxes.find((b) => b.tier === "core")!;
      try {
        await edit("sku", { ...blanket, enabled: false });
        await edit("box", { ...core, price: 8700 });
        await assert.rejects(money("money.pay", { id: a.payment, outcome: "success" }, buyer));
        assert.equal(await tx((db) => canPayBox(db, b.id)), true);
        await paid(b);
        const order = await admin(b);
        assert.equal(order.total, 9295);
        const t = await ask(b, "cancel");
        await act(order, "resolve", { ticket: t.id, decision: "approve", reason: "Before release" });
        assert.equal((await me(b)).ticket.status, "refund");
        await money(
          "money.decide",
          { id: (await me(b)).ticket.refund, memo: "Accepted", outcome: "success" },
          owner,
        );
        await commerceTick();
        assert.equal((await me(b)).stage, "cancelled");
        await assert.rejects(act(order, "release"));
        await ask(a, "cancel");
      } finally {
        await tx((db) => db.query("update catalog_config set data=$1 where id='active'", [before]));
      }
    },
  );
  await t.test(
    "BX02/BX04 • independent item, independent surface, follow restore and cross-tier draft merge",
    async () => {
      const cat = await tx((db) => catalog(db));
      const cfg = (tier: string): Preset => {
        const box = cat.boxes.find((b) => b.tier === tier)!;
        return { box, skus: box.items.map((k) => cat.skus.find((s) => s.key === k)!) };
      };
      const core = cfg("core"),
        memorial = cfg("memorial"),
        deluxe = cfg("deluxe");
      const first: Design = {
        ...body,
        items: { ...body.items, "bandana-1": alt },
        faces: { "card-1.front": { asset: alt, title: "Happy day" }, "tote-1.front": { scale: 110 } },
        templates: versions(core),
      };
      const d = await call("save", { body: first });
      const faces = facesOf(core.skus);
      const changed = bindings(first, faces)
        .filter((x) => x.usesMain)
        .map((x) => x.face.piece);
      assert.deepEqual(changed, ["pillow-1", "keychain-1", "sticker-1"]);
      const switched = { ...first, main: small };
      const art = (d: Design, k: string) => artwork(d, faces.find((x) => x.key === k)!);
      assert.equal(art(switched, "tote-1.front"), alt);
      assert.equal(art(switched, "pillow-1.front"), small);
      assert.equal(art(switched, "card-1.front"), alt);
      assert.equal(art(switched, "card-1.back"), "");
      assert.equal(art({ ...switched, items: {} }, "tote-1.front"), small);
      const memorialCopy = boxChange(first, core, memorial);
      assert.deepEqual(memorialCopy.add, ["Suncatcher"]);
      assert.deepEqual(memorialCopy.remove, ["Bandana"]);
      assert.equal(memorialCopy.next.items["bandana-1"], undefined);
      assert.equal(memorialCopy.next.items["tote-1"], alt);
      assert.equal(memorialCopy.next.note, first.note);
      const m = await call("save", { body: memorialCopy.next });
      assert.notEqual(d.id, m.id);
      assert.equal((await call("open", d)).body.items["bandana-1"], alt);
      const upgraded = boxChange(first, core, deluxe);
      assert.equal(upgraded.next.faces["tote-1.front"].scale, 110);
      assert.deepEqual(upgraded.add, ["Throw blanket"]);
      const stale = { ...first, templates: { ...versions(core), tote: 0 } };
      assert.deepEqual(boxChange(stale, core, deluxe).redo, ["Canvas tote"]);
      assert.equal(boxChange(stale, core, deluxe).next.items["tote-1"], undefined);
      await assert.rejects(call("save", { body: stale }));
    },
  );
  await t.test(
    "OR02 • invalid address and unsupported route remain blocked, editing voids old quote",
    async () => {
      const d = await call("save", { body });
      const proof = await call("proof", d);
      const approvals = Object.fromEntries(proof.rows.map((x: any) => [x.key, x.hash]));
      const quote = (v: any, address = addr) => call("quote", { ...v, address, approvals });
      const first = await quote(d);
      const again = await quote(d);
      assert.equal(first.id, again.id);
      const edit = await call("reopen", { ...d, quote: first.id });
      for (const fields of [
        { country: "GB" },
        { state: "AK" },
        { zip: "1234" },
        { recipient: "  " },
        { street: "P.O. Box 55" },
        { suite: "Post Office Box 3" },
        { street: "APO AE 0000" },
      ]) {
        await assert.rejects(quote(edit, { ...addr, ...fields }));
      }
      await assert.rejects(call("sign", { quote: first.id, agree: true }));
      const refreshed = await quote(edit, { ...addr, state: "ca", street: "125 Paper St" });
      assert.equal(refreshed.address.state, "CA");
      assert.notEqual(first.id, refreshed.id);
      assert.equal(refreshed.amounts.total, first.amounts.total);
    },
  );
  await t.test(
    "FU03/FU05/OR06/OR07 • mixed batch holds, two pet orders, crossed card, independent custody, interception and deduplicated claims",
    async () => {
      const newPet = id(),
        secondAsset = id();
      await tx(async (db) => {
        await db.query("insert into pets(id,user_id,name) values($1,$2,'Ziggy')", [newPet, buyer.id]);
        const f = await putFile(db, buyer.id, await sample(1100, "#7058aa"), "image/png", "ziggy.png");
        await db.query(
          "with sample as (insert into assets(id,user_id,pet_id,file_id,kind,printable,label) values($1,$2,$3,$4,'photo',true,'second') returning id,user_id) insert into pp_consents(id,user_id,purpose,ref,version) select id,user_id,'private-storage',id,'test-fixture' from sample",
          [secondAsset, buyer.id, newPet, f],
        );
      });
      const a = await place(),
        b = await place({ ...body, pet: newPet, main: secondAsset, items: {}, note: "A different card" });
      await paid(a);
      await paid(b);
      const aa = await release(a),
        bb = await release(b);
      const pack = (o: any, f: string) => o.packs.find((p: any) => p.factory === f).id;
      const batch = [pack(aa, "A"), pack(bb, "A")].join(",");
      const panel = () => call("adminList", {}, owner);
      await assert.rejects(commerceFile(owner, [pack(aa, "A"), pack(bb, "B")].join(",")));
      await act(aa, "pause", { reason: "Hold for sample check" });
      const paused = (await panel()).list.find((o: any) => o.id === aa.id);
      assert.ok(paused.packs.every((p: any) => p.skip && p.count > 0));
      await assert.rejects(commerceFile(owner, batch));
      await act(aa, "resume", { reason: "Verified" });
      const exported = unzipSync((await commerceFile(owner, batch)).bytes);
      const manifest = JSON.parse(strFromU8(exported["manifest.json"]));
      assert.equal(manifest.length, 2);
      for (const entry of manifest) {
        assert.ok(entry.file.startsWith("factory-A/"));
        assert.equal(hash(Buffer.from(exported[entry.file])), entry.sha256);
      }
      for (const o of [aa, bb]) {
        for (const pack of o.packs)
          await act(o, "accept", { factory: pack.factory, reason: "Confirmed receipt" });
        for (const item of o.items) {
          await act(o, "finish", item);
          await act(o, "dispatch", item);
        }
      }
      const card = (o: any) => o.items.find((i: any) => i.key === "card");
      const receive = (o: any, i: any) => act(o, "receive", { ...i, confirm: true }, warehouse);
      for (const i of aa.items.filter((i: any) => !["keychain", "card"].includes(i.key)))
        await receive(aa, i);
      await assert.rejects(receive(aa, card(bb)), /Isolated/);
      const wrong = await admin(a);
      assert.equal(wrong.current.quarantine.length, 1);
      assert.equal(wrong.current.received.length, aa.items.length - 2);
      assert.equal((await admin(b)).current.received.length, 0);
      const qc = { weight: 1100, x: 25, y: 40, z: 22, image: packagePhoto, seal: "Demo-2" };
      await assert.rejects(act(aa, "qc", qc, warehouse));
      for (const i of bb.items) await receive(bb, i);
      await act(bb, "qc", qc, warehouse);
      const shipping = {
        carrier: "TEST",
        tracking: "SAMPLE-B",
        confirm: true,
        addressVersion: 1,
        reason: "Scan",
      };
      await act(bb, "label", shipping, warehouse);
      await act(bb, "pickup", shipping);
      await act(bb, "delivered", shipping);
      assert.equal((await me(bb)).stage, "delivered");
      assert.equal((await me(aa)).stage, "producing");
      await receive(aa, card(aa));
      await assert.rejects(act(aa, "qc", qc, warehouse));
      await receive(
        aa,
        aa.items.find((i: any) => i.key === "keychain"),
      );
      await act(aa, "qc", qc, warehouse);
      const label = { ...shipping, tracking: "SAMPLE-A" };
      await act(aa, "label", label, warehouse);
      const address = { ...addr, street: "23 Example Walk", zip: "90001" };
      const t = await ask(a, "address", { address });
      assert.equal((await ask(a, "address", { address })).id, t.id);
      const approve = { ticket: t.id, reason: "Validated", decision: "approve" };
      await assert.rejects(act(aa, "resolve", approve));
      await assert.rejects(act(aa, "pickup", label));
      await act(aa, "intercept", label);
      await act(aa, "resolve", approve);
      const changed = await call("shipping", { id: a.id }, warehouse);
      assert.equal(changed.street, address.street);
      assert.equal(changed.addressVersion, 2);
      assert.equal((await me(a)).signatures[0].digest, aa.signatures[0].digest);
      await assert.rejects(act(aa, "label", { ...label, tracking: "SAMPLE-A2" }, warehouse));
      await assert.rejects(act(aa, "label", { ...label, addressVersion: 2 }, warehouse));
      const replacement = { ...label, addressVersion: 2, tracking: "SAMPLE-A2" };
      await act(aa, "label", replacement, warehouse);
      await assert.rejects(act(aa, "pickup", label));
      await act(aa, "pickup", replacement);
      await act(aa, "delivered", replacement);
      await assert.rejects(ask(a, "address", { address: addr }));
      const report = { piece: "keychain-1", issue: "missing" };
      const claim = await ask(a, "refund", report);
      assert.equal((await ask(a, "refund", report)).id, claim.id);
      await act(aa, "resolve", { ...approve, ticket: claim.id });
      const status = await me(a);
      assert.equal(status.refunds.length, 1);
      assert.equal((await ask(a, "refund", report)).id, claim.id);
      await money("money.decide", { id: status.ticket.refund, memo: "Approved", outcome: "success" }, owner);
      await commerceTick();
      assert.equal((await ask(a, "refund", { ...report, reason: "Another attempt" })).id, claim.id);
      assert.equal((await me(a)).refunds.length, 1);
      assert.equal((await me(a)).ticket, undefined);
    },
  );
  await t.test(
    "M4/M5 • E09, withdrawn grants and stop receipt before re-sign, same order and no second payment",
    async () => {
      const o = await place();
      await paid(o);
      const first = await release(o);
      const file = first.packs[0];
      await commerceFile(owner, file.id);
      const ticket = await ask(o, "art");
      await assert.rejects(commerceFile(owner, file.id));
      const decision = { ticket: ticket.id, decision: "approve", reason: "Confirmed" };
      await assert.rejects(act(first, "resolve", decision));
      await act(first, "stop", { factory: file.factory, reason: "Workshop stopped" });
      await act(first, "resolve", decision);
      const signed = await place({ ...body, items: {} }, o.id);
      assert.equal(signed.id, o.id);
      assert.equal(signed.payment, o.payment);
      assert.equal((await me(o)).revision, 2);
      await assert.rejects(commerceFile(owner, file.id));
      await assert.rejects(act(first, "release"));
      await tx(async (db) => {
        await db.query("update assets set deleted=true where id=$1", [main]);
      });
      await commerceTick();
      const restored = await admin(o);
      assert.equal(restored.job.status, "ready", restored.job.error);
      await assert.rejects(call("save", { body }));
    },
  );
});
