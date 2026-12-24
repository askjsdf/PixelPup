// Invoke the actual route on loopback, without starting a second Next server.
// The adapter only supplies Next's cookie, body and response helpers.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { credentials } from "./staff-fixture.mjs";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "../../src/pages/api/system";
import { id, root, tx } from "../../src/server/system/db";
import { moneyTick } from "../../src/server/system/money";
import { sandboxCall } from "../../src/server/system/moneyProvider";

test("M2 • authenticated HTTP rehearsal", async (t) => {
  assert.equal(process.env.PP_TEST, "1");
  const server = createServer(async (request, response) => {
    const req = request as NextApiRequest,
      res = response as NextApiResponse;
    let json = "";
    for await (const chunk of request) json += chunk;
    req.body = JSON.parse(json);
    req.cookies = Object.fromEntries(
      (request.headers.cookie || "").split("; ").map((part) => part.split("=")),
    );
    res.status = (status) => {
      res.statusCode = status;
      return res;
    };
    res.json = (value) => {
      res.end(JSON.stringify(value));
    };
    await handler(req, res);
  });
  const child = spawn(process.execPath, ["--import", "tsx", "scripts/system/money-gateway.ts"], {
    stdio: "inherit",
    env: { NODE_ENV: "test", PP_MODE: "local", PP_DATA_DIR: root, PATH: process.env.PATH },
  });
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const bind = server.address();
    assert.ok(bind && typeof bind !== "string");
    const origin = "http://127.0.0.1:" + bind.port;
    let ready = false;
    for (let i = 0; i < 80 && !ready; i++) {
      try {
        ready = !!(await sandboxCall("ping"));
      } catch {
        await delay(100);
      }
    }
    assert.ok(ready);
    const staff = await credentials("owner@pixelpup.test");
    function client(scope = "buyer") {
      let cookie = "";
      async function post(op: string, data: unknown = {}, expected = 200, referer = origin) {
        const response = await fetch(origin + "/api/system/", {
          method: "POST",
          headers: { "Content-Type": "application/json", origin: referer, cookie },
          body: JSON.stringify({ op, data, scope }),
        });
        const body = await response.json();
        assert.equal(
          response.status,
          expected,
          op + " • " + response.status + " • " + String(body.error || ""),
        );
        const next = response.headers.get("set-cookie");
        if (next) cookie = next.split(";")[0];
        return body.result;
      }
      return {
        post,
        login: async (email: string) => {
          const { challenge, inbox } = await post("auth.request", { email });
          return (await post("auth.verify", { challenge, code: inbox })).user;
        },
      };
    }
    const owner = client("staff"),
      buyer = client(),
      stranger = client();
    await owner.post("staff.login", staff);
    await buyer.login("spot@example.test");
    await stranger.login("pup@example.test");
    const post = buyer.post,
      admin = owner.post;
    const buy = async () => (await post("money.buy", { key: id() })).id;
    const pay = (id: string, outcome = "success") => post("money.pay", { id, outcome });
    const fault = (id: string, fault: string) => admin("money.fault", { id, fault });
    const query = (id: string) => post("money.get", { id });
    const refund = (ref: string, amount: number) =>
      post("money.request", { id: ref, key: id(), amount, reason: "Practice refund" });
    const decide = (id: string, outcome = "success", revoke?: number) =>
      admin("money.decide", { id, outcome, revoke, memo: "Test evidence" });
    await t.test("P01 • authenticate, reclaim original receipt, verify owner-only actions", async () => {
      const p = await buy();
      await client().post("money.get", { id: p }, 401);
      await post("money.get", { id: p }, 403, "http://localhost:3000");
      await stranger.post("money.get", { id: p }, 404);
      await post("money.adjust", {}, 403);
      await post("money.pay", { id: p, outcome: "success", fault: "drop" }, 403);
      const charged = await pay(p);
      assert.equal(charged.status, "paid");
      assert.equal((await pay(p)).wallet.available, 12);
      assert.equal((await post("money.history")).moves.length, 1);
      const move = (await post("money.history")).moves[0];
      await post("money.appeal", { serial: move.serial, reason: "Check this entry" });
      await stranger.post("money.appeal", { serial: move.serial, reason: "Not my entry" }, 400);
      assert.ok((await admin("money.admin")).issues.some((r: any) => r.id === "appeal-" + move.serial));
      const args = { id: p, key: id(), delta: 2, memo: "Correction by owner" };
      await tx(db=>db.query("update pp_staff_sessions set verified_at=now()-interval '10 minutes'"));
      await admin("money.adjust", args, 428);
      await admin("staff.renew", {...staff, code: staff.next(1)});
      for (let i = 0; i < 2; i++) await admin("money.adjust", args);
      assert.equal((await post("money.history")).available, 14);
    });
    await t.test("P02 • pending cannot be resubmitted or cancelled", async () => {
      const p = await buy();
      await pay(p, "decline");
      await pay(p, "cancel");
      const a = await pay(p, "pending");
      await post("money.cancel", { id: p }, 409);
      assert.equal((await pay(p)).status, "pending");
      await fault(a.attempts[0].id, "fail");
      assert.equal((await pay(p)).status, "paid");
    });
    await t.test("P03/P04 • callback loss, worker recovery and unordered duplicates", async () => {
      const p = (await admin("money.buy", { key: id() })).id;
      const a = await admin("money.pay", { id: p, outcome: "success", fault: "drop" });
      assert.equal(a.status, "pending");
      await tx((db) => db.query("update money_attempts set next_check=now() where payment_id=$1", [p]));
      await moneyTick();
      for (const mode of ["stale", "replay", "query"]) await fault(a.attempts[0].id, mode);
      assert.equal((await admin("money.get", { id: p })).wallet.available, 12);
    });
    await t.test("P05/P06 • expired attempts and wrong amount receive no credit", async () => {
      const p = await buy();
      await tx((db) => db.query("update money_payments set expires_at=now() where id=$1", [p]));
      await post("money.pay", { id: p, outcome: "success" }, 409);
      const q = (await admin("money.buy", { key: id() })).id;
      const invalid = await admin("money.pay", { id: q, outcome: "success", fault: "wrongAmount" });
      assert.equal(invalid.status, "review");
      assert.equal(invalid.wallet.available, 12);
    });
    await t.test("P07 • extra payment has a separate refund", async () => {
      const p = await pay(await buy());
      await fault(p.attempts[0].id, "duplicate");
      const extra = (await admin("money.admin", { search: p.id })).receipts.find(
        (r: any) => r.decision === "duplicate",
      );
      const r = await admin("money.returnExtra", { id: extra.id, key: id() });
      await decide(r.id);
      assert.equal((await query(p.id)).refunded, 0);
      assert.equal((await query(p.id)).wallet.available, p.wallet.available);
    });
    await t.test("P08 • pending partial refund, fail, retry and replay", async () => {
      const p = await pay(await buy());
      const r = await refund(p.id, 600);
      await decide(r.id, "pending", 6);
      await post("money.request", { id: p.id, key: id(), amount: 1, reason: "Retry" }, 409);
      await fault(r.id, "fail");
      assert.equal((await query(p.id)).inFlight, 0);
      const partial = await refund(p.id, 600);
      await decide(partial.id, "success", 6);
      await fault(partial.id, "replay");
      assert.equal((await query(p.id)).refunded, 600);
    });
    await t.test("P09 • dispute after partial refund and missing statement line", async () => {
      const p = await pay(await buy());
      const r = await refund(p.id, 600);
      await decide(r.id, "success", 6);
      const dispute = (decision: string) =>
        admin("money.dispute", { id: p.accepted, decision, memo: "Check evidence" });
      await dispute("open");
      await dispute("lost");
      assert.equal((await query(p.id)).dispute, "lost");
      const day = new Date().toISOString().slice(0, 10);
      const missing = await admin("money.statement", { day, variant: "missing" });
      assert.ok(missing.gaps.length);
      const normal = await admin("money.statement", { day, variant: "regular" });
      assert.equal(normal.difference, 0);
      assert.equal(normal.gaps.length, 0);
      assert.equal(normal.loss, 600);
      await moneyTick();
      assert.equal((await admin("money.statement", { day, variant: "regular" })).loss, 600);
    });
    await t.test("P10 • old pay and refund complete while new payments paused", async () => {
      const p = await pay(await buy(), "pending");
      await admin("money.control", { kind: "credits", enabled: false });
      await post("money.buy", { key: id() }, 409);
      await fault(p.attempts[0].id, "resolve");
      await decide((await refund(p.id, 1200)).id);
      assert.equal((await query(p.id)).status, "refunded");
      assert.equal((await admin("money.audit")).mismatches, 0);
    });
  } finally {
    server.close();
    server.closeAllConnections();
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      await once(child, "exit");
    }
  }
});
