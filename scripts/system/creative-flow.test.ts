// Run both Next handlers over loopback with a disposable database, local object store and payment simulator.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { readFileSync } from "node:fs";
import type { NextApiRequest, NextApiResponse } from "next";
import { unzipSync } from "fflate";
import sharp from "sharp";
import system from "../../src/pages/api/system";
import asset from "../../src/pages/api/asset";
import { id, root, tx, hash, putFile, storageTick } from "../../src/server/system/db";
import { creativeTick } from "../../src/server/system/creative";
import { sandboxCall } from "../../src/server/system/moneyProvider";

test("M3 HTTP · account → photo → preview → sandbox receipt → exact downloads", async (t) => {
  assert.equal(process.env.PP_TEST, "1");
  const server = createServer(async (request, response) => {
    const req = request as NextApiRequest,
      res = response as NextApiResponse;
    req.cookies = Object.fromEntries((request.headers.cookie || "").split("; ").map((p) => p.split("=")));
    const url = new URL(req.url!, "http://127.0.0.1");
    req.query = Object.fromEntries(url.searchParams);
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.send = (object) => {
      res.end(object);
    };
    res.json = (data) => {
      res.end(JSON.stringify(data));
    };
    if (url.pathname === "/api/asset/") return asset(req, res);
    let raw = "";
    for await (const chunk of request) raw += chunk;
    req.body = JSON.parse(raw);
    await system(req, res);
  });
  const gateway = spawn(process.execPath, ["--import", "tsx", "scripts/system/money-gateway.ts"], {
    stdio: "inherit",
    env: { PP_MODE: "local", PP_DATA_DIR: root, PATH: process.env.PATH, NODE_ENV: "test" },
  });
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const origin = "http://127.0.0.1:" + address.port;
    let online = false;
    for (let n = 0; n < 80 && !online; n++)
      try {
        online = !!(await sandboxCall("ping"));
      } catch {
        await sleep(100);
      }
    assert.ok(online);
    function session() {
      let cookie = "";
      async function post(op: string, data: unknown = {}, status = 200) {
        const response = await fetch(origin + "/api/system/", {
          method: "POST",
          headers: { "Content-Type": "application/json", origin, cookie },
          body: JSON.stringify({ op, data }),
        });
        const body = await response.json();
        assert.equal(
          response.status,
          status,
          op + " · " + response.status + " · " + String(body.error || ""),
        );
        cookie = response.headers.get("set-cookie")?.split(";")[0] || cookie;
        return body.result;
      }
      async function signIn(email: string) {
        const { challenge, inbox } = await post("auth.request", { email });
        return post("auth.verify", { challenge, code: inbox });
      }
      async function get(file: string, status = 200, download = true) {
        const response = await fetch(origin + "/api/asset/?id=" + file + (download ? "&download=1" : ""), {
          headers: { origin, cookie },
        });
        assert.equal(response.status, status, "GET file · " + response.status);
        assert.match(response.headers.get("cache-control") || "", /private, no-store/);
        if (status === 200)
          assert.match(
            response.headers.get("content-disposition") || "",
            download ? /^attachment/ : /^inline/,
          );
        return Buffer.from(await response.arrayBuffer());
      }
      return { post, get, signIn };
    }
    const a = session(),
      b = session(),
      guest = session();
    const storeDrill = process.env.PP_OBJECT_DRILL === "1";
    const offers = await guest.post("public.skills");
    assert.deepEqual(offers, [
      { kind: "portrait", price: 4, version: 1, paused: false },
      { kind: "stickers", price: 6, version: 1, paused: false },
    ]);
    const mimi = await a.signIn("mimi@example.test");
    await b.signIn("delta@example.test");
    const { id: petId } = await a.post("pet.save", {
      name: "Mimi",
      details: { traits: "Dark patch on the left" },
    });
    const image =
      "data:image/webp;base64," +
      readFileSync("public/gallery-art/captain-club-photo.webp").toString("base64");
    const photo = await a.post("photo.add", { petId, image, consent: true });
    if (storeDrill) await t.test("A1.3 · private bucket and transaction rollback over real HTTP", async () => {
      const {S3Client,HeadObjectCommand}=await import("@aws-sdk/client-s3");
      const {PP_S3_ENDPOINT:endpoint,PP_S3_BUCKET:Bucket,PP_S3_REGION:region}=process.env;
      assert.match(endpoint!,/^https:\/\/127\.0\.0\.1:\d+$/);
      const client=new S3Client({endpoint,region,forcePathStyle:true,maxAttempts:1,credentials:{
        accessKeyId:process.env.PP_S3_KEY!,secretAccessKey:process.env.PP_S3_SECRET!
      }});
      const head=(Key:string)=>client.send(new HeadObjectCommand({Bucket,Key}));
      try {
        assert.ok((await head(photo.previewId)).ContentLength);
        const anon=await fetch(endpoint+"/"+Bucket+"/"+photo.previewId,{redirect:"error"});
        assert.ok([401,403].includes(anon.status));
        await anon.body?.cancel();
        await guest.get(photo.previewId,401,false);
        let key="";
        await assert.rejects(tx(async db=>{
          key=await putFile(db,mimi.user.id,Buffer.from("rollback fixture"),"text/plain","rollback.txt");
          assert.ok((await head(key)).ContentLength);
          throw Error("synthetic refusal");
        }),/synthetic refusal/);
        assert.equal(await storageTick(),0);
        await assert.rejects(head(key),e=>(e as any)?.$metadata?.httpStatusCode===404);
        assert.equal((await tx(db=>db.query("select id from files where id=$1",[key]))).rowCount,0);
        assert.ok((await head(photo.previewId)).ContentLength);
      } finally {client.destroy();}
    });
    await t.test(
      "E01 · first sticker purchase, leave checkout, sign back in, confirm once and download twice",
      async () => {
        const dog = await b.post("pet.save", { name: "Delta" });
        const second = await b.post("photo.add", { petId: dog.id, image, consent: true });
        const draft = {
          kind: "stickers",
          style: "pop",
          petId: dog.id,
          sourceId: second.id,
          lines: ["Hey", "Yes", "Again", "Busy", "Napping", "See you"],
        };
        const saved = await b.post("creative.save", draft);
        const task = {
          ...draft,
          projectId: saved.id,
          rev: saved.rev,
          mode: "paid",
          price: 6,
          version: 1,
          key: id(),
          engine: "local",
          confirmed: true,
        };
        await b.post("creative.start", task, 409);
        assert.equal((await b.post("creative.list")).jobs.length, 0);
        const purchase = await b.post("money.buy", { key: id() });
        for (let n = 0; n < 2; n++) await b.post("money.pay", { id: purchase.id, outcome: "success" });
        await b.post("auth.logout");
        // Advance only this fixture’s resend window; all authentication still goes through HTTP.
        await tx((db) =>
          db.query("update pp_limits set expires=now()-interval '1 second' where key=$1", [
            "mail:" + hash("delta@example.test"),
          ]),
        );
        await b.signIn("delta@example.test");
        const before = await b.post("creative.list");
        assert.equal(before.balance.available, 12);
        assert.equal(before.jobs.length, 0);
        assert.deepEqual(before.projects[0].data.lines, draft.lines);
        const request = await b.post("creative.start", task);
        assert.equal((await b.post("creative.start", task)).id, request.id);
        const held=(await b.post("creative.list")).balance;
        assert.equal(held.available,6);
        assert.equal(held.reserved,6);
        await creativeTick();
        const ready = (await b.post("creative.list")).jobs[0];
        assert.equal(ready.status, "done");
        const bytes = await b.get(ready.files.archive);
        assert.equal(Object.keys(unzipSync(bytes)).length, 13);
        assert.ok((await b.get(ready.files.archive)).equals(bytes));
        await a.get(ready.files.archive, 404);
        assert.equal((await b.post("creative.list")).balance.available, 6);
        if (storeDrill) {
          await b.post("auth.logout");
          await b.get(ready.files.archive,401);
          await tx(db=>db.query("update pp_limits set expires=now()-interval '1 second' where key=$1",
            ["mail:"+hash("delta@example.test")]));
          await b.signIn("delta@example.test");
          const restored=await b.post("creative.list");
          assert.equal(restored.balance.reserved,0);
          assert.equal(restored.balance.available,6);
          assert.equal(restored.jobs[0].id,ready.id);
          assert.ok((await b.get(restored.jobs[0].files.archive)).equals(bytes));
        }
      },
    );
    const marks = [{ x: 185, y: 362, type: "eye patch", asset: photo.id }];
    const base = {
      petId,
      sourceId: photo.id,
      marks,
      style: "club",
      kind: "portrait",
      title: "Ready for fetch",
      engine: "local",
      confirmed: true,
      mode: "trial",
      price: 0,
      version: 1,
    };
    const card = await a.post("creative.save", base);
    const collection = async (jobId: string) =>
      (await a.post("creative.list")).jobs.find((j: { id: string }) => j.id === jobId);
    const list = async () => a.post("creative.list");
    assert.deepEqual((await list()).projects[0].data.marks, marks);
    await a.post("creative.save", { ...base, marks: [{ ...marks[0], x: -1 }] }, 400);
    await a.post("creative.save", { ...base, marks: [{ ...marks[0], asset: id() }] }, 400);
    const first = { ...base, projectId: card.id, rev: card.rev, key: id() };
    const trial = await a.post("creative.start", first);
    await creativeTick();
    const marked = await collection(trial.id);
    const serverOnly = await tx(
      async (db) =>
        (await db.query("select result from creative_jobs where id=$1", [trial.id])).rows[0].result,
    );
    await t.test("E02 · trial view and box preview, original asset and archive remain private", async () => {
      assert.equal(marked.status, "done");
      assert.deepEqual(marked.brief.marks, marks);
      // A licensed print selection never grants a clean digital download.
      const boxDraft = await a.post("commerce.save", {
        body: {
          pet: petId,
          tier: "core",
          main: marked.art_id,
          color: "coral",
          items: { "tote-1": photo.id },
          faces: {},
          note: "Private thank you",
        },
      });
      const before = await a.post("creative.boxes", { id: trial.id });
      assert.equal(before.drafts[0].id, boxDraft.id);
      assert.equal(before.orders.length, 0);
      const proofs = await a.post("commerce.proof", boxDraft);
      const approvals = Object.fromEntries(proofs.rows.map((r: any) => [r.key, r.hash]));
      const address = {
        recipient: "Practice Buyer",
        street: "7 Fiction St",
        city: "Sample City",
        state: "CA",
        zip: "90210",
        country: "US",
      };
      const q = await a.post("commerce.quote", { ...boxDraft, approvals, address });
      const order = await a.post("commerce.sign", { quote: q.id, agree: true });
      const used = await a.post("creative.boxes", { id: trial.id });
      assert.equal(used.drafts.length, 0);
      assert.equal(used.orders[0].id, order.id);
      assert.equal(used.orders[0].sides, proofs.rows.filter((r: any) => r.asset === marked.art_id).length);
      assert.ok(
        !JSON.stringify(used).includes(address.street) && !JSON.stringify(used).includes("Private thank you"),
      );
      await b.post("creative.boxes", { id: trial.id }, 404);
      assert.ok(marked.preview_id && marked.art_id && !marked.files);
      assert.equal((await list()).balance.available, 0);
      const preview = await a.get(marked.preview_id, 200, false);
      assert.equal((await sharp(preview).metadata()).height, 600);
      const art = (await a.post("me")).assets.find((r: { id: string }) => r.id === marked.art_id);
      assert.ok(art.previewId && !art.file_id && art.printable);
      const box = await a.get(art.previewId, 200, false);
      assert.equal((await sharp(box).metadata()).width, 384);
      await a.get(serverOnly.files.archive, 404);
      await a.get(serverOnly.masters[0], 404);
      await guest.get(marked.preview_id, 401);
      await b.get(marked.preview_id, 404);
      await b.get(photo.previewId, 404);
      await b.post("creative.start", first, 404);
      await b.post("creative.unlock", { id: trial.id, price: 4, confirmed: true }, 404);
      await a.post("creative.unlock", { id: trial.id, price: 4, confirmed: true }, 409);
    });
    await t.test("E02 · simulated payment, no silent spend, one exact unlock despite replay", async () => {
      await tx((db) =>
        db.query(
          "update creative_jobs set created_at=now()-interval '1 day',finished_at=now()-interval '1 day',expires_at=now()+interval '29 days' where id=$1",
          [trial.id],
        ),
      );
      const receipt = await a.post("money.buy", { key: id() });
      const paid = await a.post("money.pay", { id: receipt.id, outcome: "success" });
      assert.equal(paid.status, "paid");
      assert.equal((await list()).balance.available, 12);
      assert.equal((await list()).projects[0].data.title, base.title);
      for (let i = 0; i < 2; i++)
        await a.post("creative.unlock", { id: trial.id, price: 4, confirmed: true });
      const unlocked = await collection(trial.id);
      assert.deepEqual(unlocked.files, serverOnly.files);
      const archive = await a.get(unlocked.files.archive);
      assert.equal(Object.keys(unzipSync(archive)).length, 3);
      await a.get(serverOnly.masters[0], 404);
      await b.get(unlocked.files["star-card"], 404);
      await b.get(unlocked.files.archive, 404);
      assert.equal((await list()).balance.available, 8);
      const nextLook = await a.post("creative.save", { ...base, style: "wash" });
      await a.post(
        "creative.start",
        {
          ...base,
          mode: "paid",
          key: id(),
          projectId: nextLook.id,
          rev: nextLook.rev,
          style: "wash",
          price: 4,
          confirmed: false,
        },
        400,
      );
      assert.equal((await list()).balance.available, 8);
      assert.equal((await list()).jobs.length, 1);
    });
    await t.test(
      "ST05 · new sticker set from the same dog’s print art, ZIP, one caption revision, expiry",
      async () => {
        const next = {
          ...base,
          marks: [],
          kind: "stickers",
          mode: "paid",
          sourceId: marked.art_id,
          price: 6,
          key: id(),
          lines: ["Hello", "Again", "Okay", "Later", "Sleepy", "Bye"],
        };
        const pack = await a.post("creative.start", next);
        assert.equal((await a.post("creative.start", next)).id, pack.id);
        assert.equal((await list()).balance.reserved, 6);
        await creativeTick();
        const ready = await collection(pack.id);
        assert.ok(!ready.art_id && ready.files);
        assert.equal((await list()).balance.available, 2);
        const zip = unzipSync(await a.get(ready.files.archive));
        assert.equal(Object.keys(zip).length, 13);
        for (const [key, bytes] of Object.entries(zip)) {
          const meta = await sharp(bytes).metadata();
          assert.equal(meta.width, key.endsWith("overview.png") ? 1536 : 512);
          if (meta.width === 512) assert.ok(meta.hasAlpha);
        }
        const rev = await a.post("creative.edit", {
          id: ready.id,
          key: id(),
          lines: [...next.lines.slice(0, 5), "See you"],
        });
        await creativeTick();
        const result = await collection(rev.id);
        assert.equal(result.files["sticker-1"], ready.files["sticker-1"]);
        assert.notEqual(result.files["sticker-6"], ready.files["sticker-6"]);
        assert.equal((await list()).balance.available, 2);
        await b.get(result.files.archive, 404);
        await tx(async (db) => {
          await db.query("update creative_jobs set expires_at=now()-interval '1 second' where id=$1", [
            rev.id,
          ]);
          await db.query("update creative_files set expires_at=now()-interval '1 second' where job_id=$1", [
            rev.id,
          ]);
        });
        assert.ok(!(await collection(rev.id)).files);
        await a.get(result.files.archive, 404);
        await a.get(ready.files.archive);
        await a.post("auth.logout");
        await a.get(ready.files.archive, 401);
      },
    );
  } finally {
    server.close();
    server.closeAllConnections();
    if (gateway.exitCode === null && gateway.signalCode === null) {
      gateway.kill("SIGTERM");
      await once(gateway, "exit");
    }
  }
});
