import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { unzipSync } from "fflate";
import { type User, tx, id, readFile, putFile } from "../../src/server/system/db";
import { grant } from "../../src/server/system/moneyLedger";
import { creative, creativeTick, publicSkills } from "../../src/server/system/creative";
import { editImage, ProviderUncertain } from "../../src/server/system/creativeProvider";
import { photoMaster, checksum } from "../../src/server/system/creativeRender";
import sharp from "sharp";

test("M3 · Creative studio and recipe control", async (t) => {
  assert.equal(process.env.PP_TEST, "1");
  const user: User = { id: id(), email: id() + "@example.test", role: "buyer" };
  const other: User = { id: id(), email: id() + "@example.test", role: "buyer" };
  const owner: User = { id: id(), email: id() + "@example.test", role: "owner" };
  const petId = id(),
    sourceId = id(),
    photo = readFileSync("public/gallery-art/otto-photo.webp");
  await tx(async (db) => {
    for (const u of [user, other, owner])
      await db.query("insert into users(id,email,role) values($1,$2,$3)", [u.id, u.email, u.role]);
    await db.query("insert into pets(id,user_id,name) values($1,$2,'Otto')", [petId, user.id]);
    const fid = await putFile(db, user.id, photo, "image/webp", "photo.webp");
    await db.query(
      "with sample as (insert into assets(id,user_id,pet_id,file_id,kind,label) values($1,$2,$3,$4,'photo','Source') returning id,user_id) insert into pp_consents(id,user_id,purpose,ref,version) select id,user_id,'private-storage',id,'test-fixture' from sample",
      [sourceId, user.id, petId, fid],
    );
    await grant(db, user.id, id(), "manual", 20);
  });
  const api = (op: string, d: Record<string, unknown> = {}, u = user) => creative("creative." + op, d, u);
  const args = {
    key: id(),
    kind: "portrait",
    petId,
    sourceId,
    style: "club",
    title: "Our MVP",
    version: 1,
    price: 0,
    confirmed: true,
    mode: "trial",
    engine: "local",
  };
  const sql = (q: string, values: any[] = []) => tx(async (db) => (await db.query(q, values)).rows[0]);
  const job = (jid: string) => sql("select * from creative_jobs where id=$1", [jid]);
  const run = async (jid: string, status = "done") => {
    await creativeTick();
    const j = await job(jid);
    if (j.status !== status)
      assert.fail(
        JSON.stringify({
          actual: j.status,
          status,
          error: j.error,
          trace: await sql("select details from pp_audit where action='creative.test' and ref=$1", [jid]),
        }),
      );
    return j;
  };
  let trial: string, pack: string;
  const lines = ["Heard it", "Almost there", "Again!", "Who, me?", "Battery low", "Bye"];
  const stickers = { ...args, kind: "stickers", mode: "paid", lines, price: 6, key: id() };
  await t.test("E06 · two saves preserve both inputs and unrelated accounts cannot use a photo", async () => {
    const first = await api("save", args);
    const newer = await api("save", { ...args, id: first.id, rev: 1, title: "Our captain" });
    const stale = await api("save", { ...args, id: first.id, rev: 1, title: "Yesterday" });
    assert.equal(newer.rev, 2);
    assert.equal(stale.conflict, true);
    assert.equal(stale.latest.data.title, "Our captain");
    await assert.rejects(api("start", args, other), /available photo/);
    await assert.rejects(api("start", { ...args, projectId: first.id, rev: 1 }), /Another device/);
  });
  await t.test(
    "E02 · marked trial, one private master, exact original unlock, downloadable ZIP",
    async () => {
      trial = (await api("start", args)).id;
      assert.equal((await api("start", args)).id, trial);
      await assert.rejects(api("start", { ...args, key: id() }), /One trial/);
      await assert.rejects(api("start", { ...args, style: "wash" }), /changed options/);
      const j = await run(trial);
      const shot = (await api("list")).jobs[0];
      assert.ok(!shot.files && shot.preview_id && shot.art_id && !shot.unlocked_at);
      const master = j.result.masters[0];
      assert.equal((await sql("select private from files where id=$1", [master])).private, true);
      assert.equal(
        (await sql("select private from files where id=$1", [j.result.files.avatar])).private,
        true,
      );
      assert.equal((await sql("select printable from assets where file_id=$1", [master])).printable, true);
      await assert.rejects(api("unlock", { id: trial, confirmed: true, price: 4 }, other), /not found/);
      await assert.rejects(api("unlock", { id: trial, confirmed: true, price: 1 }), /price/);
      for (let i = 0; i < 2; i++) await api("unlock", { id: trial, confirmed: true, price: 4 });
      const state = await api("list");
      assert.equal(state.balance.available, 16);
      assert.deepEqual(state.jobs[0].files, j.result.files);
      assert.equal((await sql("select private from files where id=$1", [master])).private, true);
      const zip = unzipSync(await tx((db) => readFile(db, user.id, j.result.files.archive)));
      assert.equal(Object.keys(zip).length, 3);
      for (const record of j.result.details) {
        const file = Object.entries(zip).find(([p]) => p.endsWith("/" + record.name + ".png"))!;
        assert.equal(record.digest, checksum(Buffer.from(file[1])));
      }
    },
  );
  await t.test(
    "E05 · missing sixth sticker recovered once, transparent output, eleven files retained on edit",
    async () => {
      pack = (await api("start", stickers)).id;
      assert.equal((await api("list")).balance.reserved, 6);
      await sql(`update creative_jobs set config=config||'{"testMissing":"once"}'::jsonb where id=$1`, [
        pack,
      ]);
      const j = await run(pack);
      assert.equal(j.reruns, 1);
      const files = j.result.files;
      assert.equal(j.result.details.length, 13);
      assert.equal(j.art_id, null);
      assert.equal((await api("list")).balance.available, 10);
      const revised = await run(
        (await api("edit", { id: pack, key: id(), lines: [...lines.slice(0, 5), "See ya!"] })).id,
      );
      assert.equal(Object.keys(files).filter((key) => files[key] === revised.result.files[key]).length, 11);
      assert.equal((await api("list")).balance.available, 10);
      const broken = (await api("start", { ...stickers, key: id() })).id;
      await sql(`update creative_jobs set config=config||'{"testMissing":"always"}'::jsonb where id=$1`, [
        broken,
      ]);
      const failed = await run(broken, "failed");
      assert.equal(failed.reruns, 1);
      assert.equal(failed.preview_id, null);
      assert.equal((await api("list")).balance.available, 10);
      const ticket = await api("issue", { id: pack, problem: "Missing sixth file." });
      await assert.rejects(api("issue", { id: pack, problem: "Duplicate report" }), /already/);
      await assert.rejects(api("resolve", { id: pack, issue: ticket.id }), /access/);
      const fixed = await api(
        "resolve",
        {
          id: pack,
          issue: ticket.id,
          reason: "Replacing your files.",
          resolution: "repair",
          confirmed: true,
        },
        owner,
      );
      await run(fixed.id);
      assert.equal((await api("list")).balance.available, 10);
    },
  );
  await t.test(
    "E05 · unknown image dispatch is not repeated, timeout releases funds, revoke blocks dispatch",
    async () => {
      Object.assign(process.env, {
        PIXELPUP_IMAGE_ENABLED: "1",
        PIXELPUP_IMAGE_MODEL: "fixture",
        PIXELPUP_IMAGE_ACCOUNTS: user.email,
        PIXELPUP_IMAGE_KEY: "fixture",
      });
      try {
        const live = { ...args, mode: "paid", engine: "fixture", key: id(), price: 4, authorized: true };
        await assert.rejects(api("start", { ...live, authorized: false }), /data use/);
        const initial = await api("start", live);
        await api("revoke", { id: initial.id });
        assert.equal((await job(initial.id)).status, "failed");
        const work = await api("start", { ...live, key: id() });
        await sql("insert into creative_steps(job_id,slot,token) values($1,0,$2)", [work.id, id()]);
        const old = global.fetch;
        let calls = 0;
        global.fetch = async () => {
          calls++;
          throw Error("Network disabled.");
        };
        try {
          await run(work.id, "unknown");
        } finally {
          global.fetch = old;
        }
        assert.equal(calls, 0);
        await sql("update creative_jobs set created_at=now()-interval '31 minutes' where id=$1", [work.id]);
        await run(work.id, "failed");
        assert.equal((await api("list")).balance.available, 10);
        const query = {
          email: user.email,
          model: "fixture",
          refs: [photo],
          prompt: "Fixture",
          brief: { ...(await job(work.id)).brief, marks: [{ x: 212, y: 174, type: "ear", asset: sourceId }] },
          slot: 0,
          token: id(),
        };
        const expected = await sharp(await photoMaster(photo))
          .resize(1024, 1024)
          .png()
          .toBuffer();
        const result = await editImage(query, async (url, opts) => {
          assert.equal(url, "https://api.openai.com/v1/images/edits");
          assert.equal((opts!.body as FormData).getAll("image[]").length, 1);
          const text = String((opts!.body as FormData).get("prompt"));
          assert.ok(text.includes('"x":212') && !text.includes(sourceId) && !text.includes(user.email));
          return Response.json({ data: [{ b64_json: expected.toString("base64") }] });
        });
        assert.ok(result.bytes.length > 0);
        await assert.rejects(
          editImage(query, async () => {
            throw Error("Connection lost");
          }),
          ProviderUncertain,
        );
      } finally {
        for (const k of Object.keys(process.env)) if (k.startsWith("PIXELPUP_IMAGE_")) delete process.env[k];
      }
    },
  );
  await t.test(
    "E11 · permissions, approval gate, staged release and rollback preserve purchases",
    async () => {
      await assert.rejects(api("admin"), /access/);
      const info = await api("admin", {}, owner);
      const rec = info.versions.find((v: any) => v.kind === "portrait");
      const { version } = await api("draft", { ...rec.recipe, kind: "portrait", points: 8 }, owner);
      await assert.rejects(api("sample", { kind: "portrait", version, index: 0 }, owner), /permission/);
      const samples = await api("sample", { kind: "portrait", version, index: 0, licensed: true }, owner);
      assert.equal(samples.results.length, 2);
      assert.equal(samples.results[0].verified, 3);
      const publish = {
        kind: "portrait",
        reason: "Reviewed sample batch.",
        confirmed: true,
        version,
        reviewed: true,
      };
      await assert.rejects(api("publish", publish, owner), /Five dogs/);
      const scores = Array.from({ length: 20 }, () => ({ found: true, score: 4, blocked: false }));
      await api("publish", { ...publish, scores, audience: user.email }, owner);
      assert.equal((await api("list")).skills[0].points, 8);
      assert.equal((await api("list", {}, other)).skills[0].points, 4);
      assert.equal((await tx(publicSkills))[0].price, 4);
      await api("publish", publish, owner);
      assert.equal((await tx(publicSkills))[0].price, 8);
      await api("pause", publish, owner);
      assert.equal((await tx(publicSkills))[0].paused, true);
      assert.ok((await api("list")).jobs.find((j: any) => j.id === trial).files.avatar);
      await api("resume", { ...publish, retested: true }, owner);
      assert.equal((await tx(publicSkills))[0].paused, false);
      assert.equal((await api("list", {}, other)).skills[0].points, 8);
      await api("rollback", publish, owner);
      assert.equal((await api("list")).skills[0].points, 4);
      assert.ok((await api("list")).jobs.find((j: any) => j.id === trial).files.avatar);
    },
  );
});
