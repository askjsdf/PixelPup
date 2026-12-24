// Real Supabase SDK, disposable loopback protocol double. No Supabase service,
// customer data or configured credentials. Assertions cover the SDK and the
// integration boundary only. The test double does not exercise hosted RLS.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const anon = "fixture-publishable-" + randomUUID();
const bucket = "sandbox-private";
const prefix = "/storage/v1/object/" + bucket;
const buyer = "milo@example.test",
  other = "otto@example.test";
const otp = "456789";
const objects = new Map(),
  sessions = new Map(),
  issued = new Set();
const sandboxUsers = new Map(
  [buyer, other].map((email) => [
    email,
    {
      id: randomUUID(),
      email,
      aud: "authenticated",
      role: "authenticated",
      app_metadata: {},
      user_metadata: {},
    },
  ]),
);
const requests = [],
  unexpected = [];
const server = createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, "http://127.0.0.1");
  const route = req.method + " " + pathname;
  requests.push(route);
  const chunks = [];
  for await (const b of req) chunks.push(b);
  const body = Buffer.concat(chunks);
  const input = () => JSON.parse(body.toString());
  function json(status, value) {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(value));
  }
  function reject(status, code) {
    return json(status, { statusCode: String(status), code, message: code, error_code: code });
  }
  function mismatch() {
    unexpected.push(route);
    reject(400, "unsupported");
  }
  const key = req.headers.authorization;
  if (req.headers.apikey !== anon) return mismatch();
  if (route === "POST /auth/v1/otp") {
    const { email, create_user } = input();
    if (!sandboxUsers.has(email) || create_user !== false || key !== "Bearer " + anon) return mismatch();
    if (issued.has(email)) return reject(429, "over_email_send_rate_limit");
    issued.add(email);
    return json(200, {});
  }
  if (route === "POST /auth/v1/verify") {
    const { email, type, token } = input();
    if (type !== "email" || !sandboxUsers.has(email)) return mismatch();
    if (token !== otp || !issued.delete(email)) return reject(403, "otp_expired");
    const access_token = randomUUID(),
      user = sandboxUsers.get(email);
    sessions.set("Bearer " + access_token, user);
    return json(200, {
      access_token,
      user,
      refresh_token: randomUUID(),
      token_type: "bearer",
      expires_in: 3600,
    });
  }
  const user = sessions.get(key);
  if (!user) return reject(401, "unavailable");
  if (route === "GET /auth/v1/user") return json(200, user);
  if (route === "POST /auth/v1/logout" && searchParams.get("scope") === "local") {
    sessions.delete(key);
    res.writeHead(204);
    res.end();
    return;
  }
  if (route === "DELETE " + prefix) {
    const { prefixes } = input();
    if (!Array.isArray(prefixes) || prefixes.length !== 1) return mismatch();
    if (objects.get(prefixes[0])?.owner !== user.id) return reject(403, "access_denied");
    objects.delete(prefixes[0]);
    return json(200, [{ name: prefixes[0] }]);
  }
  if (!pathname.startsWith(prefix + "/")) return mismatch();
  const path = pathname.slice(prefix.length + 1),
    entry = objects.get(path);
  if (req.method === "POST") {
    if (req.headers["x-upsert"] !== "false" || !path.startsWith(user.id + "/")) return mismatch();
    if (entry) return reject(409, "duplicate");
    const Id = randomUUID();
    objects.set(path, { owner: user.id, body, Id });
    return json(200, { Id, Key: bucket + "/" + path });
  }
  if (req.method === "GET") {
    if (!entry) return reject(404, "not_found");
    if (entry.owner !== user.id) return reject(403, "access_denied");
    res.writeHead(200, { "content-type": "application/octet-stream" });
    res.end(entry.body);
    return;
  }
  mismatch();
});

test("S2.6 Supabase JS • SDK to loopback fixture only", async (t) => {
  const lock = JSON.parse(readFileSync(new URL("./package-lock.json", import.meta.url)));
  for (const pkg of ["supabase-js", "auth-js", "storage-js"])
    assert.equal(lock.packages["node_modules/@supabase/" + pkg].version, "2.121.0");
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE link(issuer TEXT, subject TEXT, internal_id TEXT UNIQUE, PRIMARY KEY(issuer,subject));" +
      "CREATE TABLE library(internal_id TEXT, work TEXT, authorized INTEGER)",
  );
  const nativeId = randomUUID(),
    oldWork = randomUUID();
  db.prepare("INSERT INTO library VALUES (?,?,1)").run(nativeId, oldWork);
  const fromNative = (id) =>
    db.prepare("SELECT * FROM library WHERE internal_id=? AND authorized=1").get(id);
  const resolve = (issuer, sub) =>
    db.prepare("SELECT internal_id FROM link WHERE issuer=? AND subject=?").get(issuer, sub)?.internal_id;
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const nativeFetch = globalThis.fetch;
  const fakeTransport = (input, options) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    assert.equal(url.origin, origin);
    return nativeFetch(input, { ...options, redirect: "error", signal: AbortSignal.timeout(3000) });
  };
  const client = () =>
    createClient(origin, anon, {
      global: { fetch: fakeTransport },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  const alice = client(),
    bob = client(),
    outsider = client();
  t.after(() => {
    for (const c of [alice, bob, outsider]) c.auth.stopAutoRefresh();
    server.close();
    server.closeAllConnections();
    db.close();
  });
  const send = (customer, email) =>
    customer.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  const verify = (customer, email, token = otp) => customer.auth.verifyOtp({ email, token, type: "email" });
  const files = (c) => c.storage.from(bucket);
  const binary = Buffer.from("synthetic fixture " + randomUUID());
  let sub, bearer, key;
  await t.test("Auth request uses email-only verification and no implicit account creation", async () => {
    const result = await send(alice, buyer);
    assert.equal(result.error, null);
    assert.equal(result.data.session, null);
    assert.equal((await send(alice, buyer)).error?.status, 429);
    assert.equal((await verify(alice, buyer, "000000")).error?.status, 403);
    const login = await verify(alice, buyer);
    assert.equal(login.error, null);
    bearer = login.data.session.access_token;
    sub = login.data.user.id;
    assert.equal((await verify(outsider, buyer)).error?.status, 403);
    assert.equal((await alice.auth.getUser(bearer)).data.user.id, sub);
    await send(bob, other);
    assert.equal((await verify(bob, other)).error, null);
  });
  await t.test("Do not inherit internal IDs by email, provider change or unverified metadata", async () => {
    assert.equal(resolve(origin, sub), undefined);
    const link = db.prepare("INSERT INTO link VALUES (?,?,?)");
    // Only a trusted migration approval creates this binding.
    link.run(origin, sub, nativeId);
    assert.throws(() => link.run(origin, sub, randomUUID()));
    assert.equal(fromNative(resolve(origin, sub)).work, oldWork);
    assert.equal(resolve("different-issuer", sub), undefined);
    const replacement = { ...sandboxUsers.get(buyer), id: randomUUID() };
    assert.equal(resolve(origin, replacement.id), undefined);
    assert.equal(resolve(origin, sandboxUsers.get(other).id), undefined);
  });
  await t.test(
    "Storage upload forbids upsert; two same-key requests yield one immutable object",
    async () => {
      key = sub + "/" + randomUUID();
      const put = () =>
        files(alice).upload(key, binary, { contentType: "application/octet-stream", upsert: false });
      const pair = await Promise.all([put(), put()]);
      assert.equal(pair.filter((x) => !x.error).length, 1);
      assert.equal(pair.filter((x) => x.error).length, 1);
      assert.equal(requests.filter((x) => x === "POST " + prefix + "/" + key).length, 2);
      assert.equal(pair.find((x) => x.data).data.path, key);
      const read = await files(alice).download(key);
      assert.equal(read.error, null);
      assert.deepEqual(Buffer.from(await read.data.arrayBuffer()), binary);
      assert.ok((await files(outsider).download(key)).error);
      assert.ok((await files(bob).download(key)).error);
      assert.ok((await files(bob).remove([key])).error);
      assert.equal(objects.size, 1);
    },
  );
  await t.test(
    "Database rollback compensates only the new upload, preserving the earlier object",
    async () => {
      const copy = sub + "/" + randomUUID();
      const upload = await files(alice).upload(copy, binary, { upsert: false });
      assert.equal(upload.error, null);
      db.exec("BEGIN");
      assert.throws(() => db.prepare("INSERT INTO link VALUES (?,?,?)").run(origin, sub, nativeId));
      db.exec("ROLLBACK");
      assert.equal((await files(alice).remove([copy])).error, null);
      assert.ok((await files(alice).download(copy)).error);
      assert.ok(objects.has(key));
    },
  );
  await t.test(
    "PixelPup must enforce consent before Storage and preserve internal library on provider rollback",
    async () => {
      async function controlledRead() {
        const actor = (await alice.auth.getUser(bearer)).data.user;
        const id = actor && resolve(origin, actor.id);
        if (!id || !fromNative(id)) throw Error("revoked");
        return files(alice).download(key);
      }
      assert.equal((await controlledRead()).error, null);
      db.prepare("UPDATE library SET authorized=0 WHERE internal_id=?").run(nativeId);
      const downloads = requests.filter((x) => x === "GET " + prefix + "/" + key).length;
      await assert.rejects(controlledRead(), /revoked/);
      assert.equal(requests.filter((x) => x === "GET " + prefix + "/" + key).length, downloads);
      // A bucket ownership policy alone cannot observe a PixelPup revocation.
      assert.equal((await files(alice).download(key)).error, null);
      assert.equal((await files(alice).remove([key])).error, null);
      assert.equal(objects.size, 0);
      assert.equal((await alice.auth.signOut({ scope: "local" })).error, null);
      assert.ok((await alice.auth.getUser(bearer)).error);
      db.exec("DELETE FROM link");
      assert.equal(resolve(origin, sub), undefined);
      assert.equal(fromNative(nativeId), undefined);
      assert.equal(db.prepare("SELECT work FROM library WHERE internal_id=?").get(nativeId).work, oldWork);
    },
  );
  assert.deepEqual(unexpected, []);
  assert.equal(
    requests.some((r) => r.includes("/public/") || r.includes("/sign/")),
    false,
  );
  console.log("Loopback requests:", requests.length);
});
