// Synthetic photos and a disposable database. No external addresses or customer files.
import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32 } from "node:zlib";
import { createServer } from "node:http";
import { once } from "node:events";
import type { NextApiRequest, NextApiResponse } from "next";
import sharp from "sharp";
import { account, personalFile, photoUpload } from "../../src/server/system/accounts";
import { commerce } from "../../src/server/system/commerce";
import { expireUploads, upload } from "../../src/server/system/upload";
import { hash, tx, type User } from "../../src/server/system/db";
import { challenge, cookieName, verify } from "../../src/server/system/identity";
import { inspectPhoto, photoChunk, photoLimit } from "../../src/lib/validatePhoto";
import { photoForBox, photoFrame } from "../../src/lib/photoForBox";
import { uploadPhoto } from "../../src/components/system/uploadPhoto";
import system from "../../src/pages/api/system";

assert.equal(process.env.PP_TEST, "1");

async function buyer(email: string) {
  const c = await challenge(email);
  const { user, session } = await verify({ challenge: c.challenge, code: c.inbox });
  const pet = await tx(db => account(db, "pet.save", { name: "Pepper" }, user)) as {id: string};
  return { user, session, petId: pet.id };
}

const photo = (width = 620, height = 480) => sharp({ create: {
  width, height, channels: 3, background: "#4592cc",
} });
const url = (data: Buffer, mime: string) => "data:" + mime + ";base64," + data.toString("base64");
const start = (data: Buffer, petId: string, mime = "image/png") =>
  ({ digest: hash(data), petId, size: data.length, mime, consent: true });
const run = (user: User, op: string, d: object): Promise<any> => upload("upload." + op, d, user);
const rows = async (sql: string, values: any[] = []) => tx(async db => (await db.query(sql, values)).rows);

function pngChunk(kind: string, n: number) {
  const bytes = Buffer.alloc(n + 12, 65);
  bytes.writeUInt32BE(n);
  bytes.write(kind, 4);
  bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)), n + 8);
  return bytes;
}

test("A2.3 · JPG, PNG, static WebP, advisory hints, no AI approval required", async t => {
  const { user, petId } = await buyer("static@upload.test");
  const png = await photo().png().toBuffer();
  const old = await photoUpload({ consent: true, petId, image: url(png, "image/png") }, user);
  const before = await personalFile(user, old.previewId);
  assert.equal(old.warning, undefined);
  const low = await photo().resize(300, 440).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  const rotated = await photoUpload({ consent: true, petId, image: url(low, "image/jpeg") }, user);
  assert.ok(rotated.warning);
  assert.deepEqual([rotated.width, rotated.height], [440, 300]);
  const metadata = await sharp((await personalFile(user, rotated.previewId)).bytes).metadata();
  assert.equal(metadata.exif, undefined);
  const webp = await photo(720, 960).webp().toBuffer();
  const w = await photoUpload({ consent: true, petId, image: url(webp, "image/webp") }, user);
  assert.equal(w.width, 720);
  assert.deepEqual(await rows("select distinct purpose from pp_consents where user_id=$1", [user.id]),
    [{ purpose: "private-storage" }]);
  assert.equal((await rows("select id from assets where user_id=$1 and printable", [user.id])).length, 3);

  await t.test("animated PNG/WebP, corruption, MIME mismatch and oversized inputs preserve the original", async () => {
    const apng = Buffer.concat([png.subarray(0,33), pngChunk("acTL", 8), png.subarray(33)]);
    const animated = await sharp(Buffer.from([200, 10, 5, 12, 30, 50]), {
      raw: {width: 1, height: 2, channels: 3, pageHeight: 1},
    }).webp({loop:0, delay:[150,150]}).toBuffer();
    assert.equal((await sharp(animated).metadata()).pages, 2);
    const corrupt = Buffer.from(png);
    corrupt[50] ^= 0xff;
    const invalid: [Buffer, string][] = [
      [apng, "image/png"], [animated, "image/webp"], [corrupt, "image/png"],
      [webp.subarray(0,-10), "image/webp"], [low.subarray(0,-3), "image/jpeg"],
      [png, "image/jpeg"], [Buffer.alloc(photoLimit+1), "image/png"],
    ];
    for (const [data, mime] of invalid) {
      assert.throws(() => inspectPhoto(data, mime));
      await assert.rejects(photoUpload({consent: true, petId, image: url(data, mime)}, user));
    }
    assert.deepEqual((await personalFile(user, old.previewId)).bytes, before.bytes);
    assert.equal((await rows("select id from assets where user_id=$1", [user.id])).length, 3);
  });
});

test("A2.6 · signed-in HTTP upload, exact 12 MiB, dropped ACK, resume, one asset", async t => {
  const a = await buyer("a@upload.test"), b = await buyer("b@upload.test");
  const image = await photo(1200, 1800).png().toBuffer();
  // A valid ancillary PNG chunk takes this source exactly to the declared limit.
  const bytes = Buffer.concat([image.subarray(0,-12), pngChunk("ppUp", photoLimit-image.length-12), image.subarray(-12)]);
  assert.equal(bytes.length, photoLimit);
  const original = new Blob([new Uint8Array(bytes)], {type:"image/png"});
  const server = createServer(async (request, response) => {
    const req = request as NextApiRequest, res = response as NextApiResponse;
    req.cookies = Object.fromEntries((request.headers.cookie || "").split("; ").map(p => p.split("=")));
    res.status = status => { res.statusCode = status; return res; };
    res.json = d => res.end(JSON.stringify(d));
    let raw = "";
    for await (const chunk of request) raw += chunk;
    req.body = JSON.parse(raw);
    await system(req, res);
  });
  server.listen(0,"127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); server.close(); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = "http://127.0.0.1:" + address.port;
  const fetchRequest = globalThis.fetch;
  let ack = 0, drop = true, finishDrop = true;
  t.mock.method(globalThis, "fetch", async (path: string, init: RequestInit) => {
    assert.equal(path, "/api/system/");
    const { op, data } = JSON.parse(String(init.body));
    assert.ok(Buffer.byteLength(String(init.body)) < 320000);
    const res = await fetchRequest(origin + path, { ...init, headers: {
      "Content-Type":"application/json", origin, cookie: cookieName + "=" + a.session,
    }});
    if (!res.ok) throw Error(await res.text());
    if (op === "upload.chunk") {
      assert.equal(data.offset, ack);
      ack += Buffer.from(data.chunk, "base64").length;
      if (drop && ack >= 5 * photoChunk) {
        drop = false;
        await res.text();
        throw Error("Synthetic lost chunk receipt");
      }
    }
    if (op === "upload.finish" && finishDrop) {
      finishDrop = false;
      await res.text();
      throw Error("Synthetic lost final receipt");
    }
    return res;
  });
  const args = { petId: a.petId, image: original, consent: true };
  await assert.rejects(uploadPhoto({...args, consent:false}), /Confirm/);
  await assert.rejects(uploadPhoto(args), /resume/);
  assert.equal(ack, photoChunk * 5);
  const { uploadId, received } = await run(a.user, "start", start(bytes, a.petId));
  assert.equal(received, ack);
  assert.equal((await rows("select id from assets where user_id=$1", [a.user.id])).length, 0);
  const first = { uploadId, offset:0, chunk:bytes.subarray(0, photoChunk).toString("base64") };
  assert.equal((await run(a.user,"chunk",first)).received, ack);
  await assert.rejects(run(a.user,"chunk",{...first, chunk: Buffer.alloc(photoChunk).toString("base64")}));
  await assert.rejects(run(a.user,"chunk",{...first, offset:ack+photoChunk}));
  await assert.rejects(run(a.user,"finish",{uploadId}));
  await assert.rejects(run(b.user,"start",start(bytes, a.petId)));
  await assert.rejects(run(b.user,"chunk", first));
  await assert.rejects(run(b.user,"finish",{uploadId}));
  const progress: number[] = [];
  await assert.rejects(uploadPhoto({...args, onProgress: done => progress.push(done)}), /resume/);
  assert.equal(progress[0], received);
  assert.equal(progress.at(-1), photoLimit);
  assert.equal(ack, photoLimit);
  const saved = await uploadPhoto(args);
  const duplicate = await run(a.user,"finish",{uploadId});
  assert.equal(saved.id, duplicate.id);
  assert.equal((await rows("select id from assets where user_id=$1", [a.user.id])).length, 1);
  assert.equal((await rows("select id from files where user_id=$1", [a.user.id])).length, 1);
  assert.equal((await rows("select 1 from pp_upload_chunks where upload_id=$1", [uploadId])).length, 0);
  assert.deepEqual([saved.width, saved.height], [1200,1800]);
  await assert.rejects(personalFile(b.user, saved.previewId));
  // Only private storage was authorized. Photo-only proofing must not start a model job.
  const draft = await commerce("commerce.save", {
    body: {pet:a.petId,main:saved.id,tier:"core",color:"coral",note:"",items:{},faces:{}},
  },a.user);
  const proof = await commerce("commerce.proof", draft, a.user);
  assert.equal(proof.rows.length, 7);
  assert.equal((await rows("select 1 from creative_jobs where user_id=$1", [a.user.id])).length, 0);
  assert.deepEqual(await rows("select distinct purpose from pp_consents where user_id=$1", [a.user.id]),
    [{ purpose: "private-storage" }]);
  await tx(db=>account(db,"asset.delete",{id:saved.id,confirm:true},a.user));
  await assert.rejects(run(a.user,"finish",{uploadId}), {status:410});
  await assert.rejects(personalFile(a.user, saved.previewId));
});

test("A2.4 / A2.6 · invalid staged images, bounds, concurrency and 24-hour cleanup", async () => {
  const { user, petId } = await buyer("pending@upload.test");
  const image = await photo().png().toBuffer();
  const input = start(image,petId);
  await assert.rejects(run(user,"start",{...input,size:photoLimit+1}));
  await assert.rejects(run(user,"start",{...input,consent:false}));
  await assert.rejects(run(user,"start",{...input,mime:"image/gif"}));
  const open = async (data = input, bytes = image) => {
    const {uploadId} = await run(user,"start",data);
    await run(user,"chunk",{uploadId, offset:0, chunk:bytes.toString("base64")});
    return uploadId;
  };
  const broken = Buffer.alloc(image.length);
  for (const d of [input, start(broken,petId)]) {
    const uploadId = await open(d,broken);
    await assert.rejects(run(user,"finish",{uploadId}));
    assert.equal((await rows("select 1 from pp_upload_chunks where upload_id=$1", [uploadId])).length, 0);
  }
  const old = await open();
  const expiry = (await rows("select extract(epoch from (expires_at-created_at)) seconds from pp_uploads where id=$1", [old]))[0];
  assert.equal(+expiry.seconds, 86400);
  await rows("update pp_uploads set expires_at=now() where id=$1", [old]);
  await assert.rejects(run(user, "finish", {uploadId:old}), {status:404});
  assert.equal(await expireUploads(), 1);
  assert.equal(await expireUploads(), 0);
  assert.equal((await rows("select 1 from pp_upload_chunks where upload_id=$1", [old])).length, 0);
  const uploadId = await open();
  const results = await Promise.all([run(user,"finish",{uploadId}),run(user,"finish",{uploadId})]);
  assert.equal(results[0].id,results[1].id);
  await rows("update pp_uploads set expires_at=now() where id=$1", [uploadId]);
  assert.equal(await expireUploads(), 1);
  assert.equal((await personalFile(user,results[0].previewId)).mime,"image/jpeg");
});


test("ST03 · native-resolution studio framing, no preview used as source", async () => {
  const original = new File([new Uint8Array(await photo(4096,3072).jpeg().toBuffer())], "uncropped.jpg", {type:"image/jpeg"});
  assert.equal(await photoForBox(original), original);
  assert.deepEqual(photoFrame(4096,3072,{x:0.5,y:0.5,zoom:1}), {side:3072,left:512,top:0});
  assert.deepEqual(photoFrame(4096,3072,{x:0.75,y:0.25,zoom:2}), {side:1536,left:2304,top:0});
  assert.deepEqual(photoFrame(3072,4096,{x:0,y:1,zoom:2}), {side:1536,left:0,top:2560});
  assert.throws(()=>photoFrame(4096,3072,{x:0.5,y:0.5,zoom:0}));
});
