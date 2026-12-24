import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { id, tx, type User } from "../../src/server/system/db";
import {
  money,
  moneyTick,
  reserve,
  release,
  settle,
  wallet,
  requestRefund,
  createPayment,
  paymentState,
} from "../../src/server/system/money";
import { grant } from "../../src/server/system/moneyLedger";
import { sandboxCall, sandboxFile } from "../../src/server/system/moneyProvider";

test("M2 • independent gateway, credit accounting and failure recovery", async (t) => {
  assert.equal(process.env.PP_TEST, "1");
  const gateway = spawn(process.execPath, ["--import", "tsx", "scripts/system/money-gateway.ts"], {
    stdio: "inherit",
    env: { NODE_ENV: "test", PP_MODE: "local", PP_DATA_DIR: process.env.PP_DATA_DIR, PATH: process.env.PATH },
  });
  const stop = async () => {
    if (gateway.exitCode === null) {
      gateway.kill("SIGTERM");
      await once(gateway, "exit");
    }
  };
  try {
    let ready = false;
    for (let i = 0; i < 80 && !ready; i++) {
      try {
        ready = !!(await sandboxCall("ping"));
      } catch {
        await delay(100);
      }
    }
    assert.ok(ready, "gateway failed to start");
    const scope = JSON.parse(readFileSync(sandboxFile(), "utf8"));
    assert.equal((await fetch("http://127.0.0.1:" + scope.port, { method: "POST" })).status, 403);
    async function user(role: User["role"] = "buyer"): Promise<User> {
      const u = { id: id(), email: id() + "@example.test", role };
      await tx(async (db) => {
        await db.query("insert into users(id,email,role) values($1,$2,$3)", [u.id, u.email, u.role]);
      });
      return u;
    }
    const owner = await user("owner"),
      buyer = await user();
    const op = (action: string, data: any = {}, actor: User = owner) => money("money." + action, data, actor);
    const buy = async (actor = owner) => (await op("buy", { key: id() }, actor)).id;
    const balance = (u = owner) => tx((db) => wallet(db, u.id));
    const charge = (p: string, outcome: string = "success", fault?: string, u = owner) =>
      op("pay", { id: p, outcome, fault }, u);
    const request = async (p: string, amt: number, u = owner) =>
      (await op("request", { id: p, amount: amt, key: id(), reason: "Practice return" }, u)).id;
    const decide = (refund: string, outcome: string, revoke?: number) =>
      op("decide", { id: refund, memo: "Verified sample receipt", outcome, revoke });
    const fault = (ref: string, event: string) => op("fault", { id: ref, fault: event });
    const read = (p: string, u = owner) => op("get", { id: p }, u);
    async function paidBox(u: User) {
      // Isolate the money layer by seeding an accepted 92.95 box receipt in both ledgers.
      const attempt = id(),
        receipt = await sandboxCall<any>("charge", {
          attempt,
          amount: 9295,
          result: "success",
          fault: "drop",
        });
      const p = await tx(async (db) => {
        const p = await createPayment(db, u.id, "box", id(), 9295, 6, new Date(Date.now() + 99999));
        await db.query(
          "insert into money_attempts(id,payment_id,outcome,status) values ($1,$2,'success','success')",
          [attempt, p],
        );
        await db.query(
          "insert into money_receipts(id,attempt_id,payment_id,amount,currency,paid_at,decision) values($1,$2,$3,9295,'USD',$4,'accepted')",
          [receipt.id, attempt, p, receipt.timestamp],
        );
        await db.query("update money_payments set status='paid',accepted=$2 where id=$1", [p, receipt.id]);
        await grant(db, u.id, p, "box", 6);
        return p;
      });
      return { p, receipt };
    }
    await t.test(
      "PY05 • $92.95 box + $12 pack − $20 refund − $3 fees = $81.95 expected, $81 settled",
      async () => {
        // Keep these three entries on a single UTC date.
        if (Date.now() % 86400000 > 86397000) await delay(3100);
        const u = await user();
        const { p } = await paidBox(u);
        await charge(await buy(u), "success", undefined, u);
        await decide(await tx((db) => requestRefund(db, p, 2000, "One item return", id())), "success");
        const day = new Date().toISOString().slice(0, 10);
        const normal = await op("statement", { day, variant: "regular" });
        assert.deepEqual(
          [normal.captured, normal.refunded, normal.fee, normal.expected, normal.paid, normal.difference],
          [10495, 2000, 300, 8195, 8195, 0],
        );
        assert.deepEqual(normal.daily, { boxes: 9295, credits: 1200, other: 0 });
        assert.equal(normal.gaps.length, 0);
        const short = await op("statement", { day, variant: "short" });
        assert.deepEqual([short.expected, short.paid, short.difference], [8195, 8100, 95]);
        assert.ok((await op("admin")).issues.some((r: any) => r.summary.includes("95 cents")));
      },
    );
    await t.test("P01 • charge exactly once, no unauthorised reads", async () => {
      const key = id(),
        a = await op("buy", { key }),
        b = await op("buy", { key });
      assert.equal(a.id, b.id);
      const p = await charge(a.id);
      assert.equal(p.status, "paid");
      await charge(a.id);
      assert.equal((await balance()).available, 12);
      await assert.rejects(read(a.id, buyer));
      await assert.rejects(op("admin", {}, buyer));
      assert.equal((await op("history")).moves.length, 1);
    });
    await t.test(
      "P02 • terminal declines allow deliberate retry; pending cannot be resubmitted",
      async () => {
        const p = await buy();
        assert.equal((await charge(p, "decline")).status, "open");
        assert.equal((await charge(p, "cancel")).status, "open");
        const held = await charge(p, "pending");
        assert.equal(held.status, "pending");
        assert.equal((await charge(p)).attempts.length, 3);
        await fault(held.attempts[0].id, "resolve");
        assert.equal((await read(p)).status, "paid");
      },
    );
    await t.test("P03 and E07 • lost notification recovered by worker", async () => {
      const p = await buy();
      await charge(p, "success", "drop");
      assert.equal((await read(p)).status, "pending");
      await tx(async (db) => {
        await db.query("update money_attempts set next_check=now() where payment_id=$1", [p]);
      });
      await moneyTick();
      assert.equal((await read(p)).status, "paid");
    });
    await t.test("P04 • concurrent delivery, stale and repeated events", async () => {
      const before = (await balance()).available,
        p = await buy();
      await Promise.all([charge(p), charge(p)]);
      const a = (await read(p)).attempts[0].id;
      for (const f of ["replay", "replay", "stale", "query"]) await fault(a, f);
      await moneyTick();
      assert.equal((await read(p)).status, "paid");
      assert.equal((await balance()).available, before + 12);
    });
    await t.test("P05/P06 • late capture, amount or currency mismatch and disabled environment", async () => {
      const before = await balance();
      for (const kind of ["late", "wrongAmount", "wrongCurrency"]) {
        const invalid = await charge(await buy(), "success", kind);
        assert.equal(invalid.status, "review");
        const c = (await op("admin", { search: invalid.id })).receipts[0];
        await decide((await op("returnExtra", { id: c.id, key: id() })).id, "success");
        const closed = await read(invalid.id);
        assert.equal(closed.status, "closed");
        assert.equal(closed.refunds[0].currency, c.currency);
      }
      assert.deepEqual(await balance(), before);
      const mode = process.env.PP_MODE;
      try {
        process.env.PP_MODE = "live";
        await assert.rejects(op("admin"));
        assert.throws(() => sandboxFile());
      } finally {
        process.env.PP_MODE = mode;
      }
    });
    await t.test("P07 • real second receipt refunded without revoking original credits", async () => {
      const p = await charge(await buy()),
        before = await balance();
      await fault(p.attempts[0].id, "duplicate");
      const r = (await op("admin")).receipts.find(
        (r: any) => r.payment_id === p.id && r.decision === "duplicate",
      );
      const refund = await op("returnExtra", { id: r.id, key: id() });
      await decide(refund.id, "success");
      assert.equal((await read(p.id)).status, "paid");
      assert.deepEqual(await balance(), before);
    });
    await t.test("P08 • concurrent refunds, frozen sources, unknown and rejected results", async () => {
      const p = await buy(buyer);
      await charge(p, "success", undefined, buyer);
      const tries = await Promise.allSettled([request(p, 600, buyer), request(p, 1200, buyer)]);
      assert.equal(tries.filter((r) => r.status === "fulfilled").length, 1);
      const rid = (await read(p, buyer)).refunds[0].id;
      assert.equal((await balance(buyer)).frozen, 12);
      await decide(rid, "decline");
      assert.equal((await balance(buyer)).available, 12);
      const part = await request(p, 600, buyer);
      await decide(part, "pending", 6);
      await assert.rejects(request(p, 601, buyer));
      await fault(part, "resolve");
      await fault(part, "replay");
      assert.equal((await balance(buyer)).available, 6);
      await assert.rejects(request(p, 601, buyer));
      assert.equal((await read(p, buyer)).refunded, 600);
    });
    await t.test("E05 • final credits contested by two tasks, no duplicate releases", async () => {
      const keys = [id(), id()];
      const tries = await Promise.allSettled(keys.map((task) => tx((db) => reserve(db, buyer.id, task, 6))));
      assert.equal(tries.filter((r) => r.status === "fulfilled").length, 1);
      const task = keys[tries.findIndex((r) => r.status === "fulfilled")];
      assert.equal((await balance(buyer)).reserved, 6);
      await tx((db) => release(db, buyer.id, task));
      await tx((db) => release(db, buyer.id, task));
      assert.equal((await balance(buyer)).available, 6);
      await assert.rejects(tx((db) => settle(db, buyer.id, task)));
    });
    await t.test("M7 • 100 races for the final 6 credits with exact source restoration", async () => {
      const u = await user();
      await tx((db) => grant(db, u.id, id(), "box", 6));
      for (let i = 0; i < 100; i++) {
        const task = [id(), id()];
        const results = await Promise.allSettled(task.map((k) => tx((db) => reserve(db, u.id, k, 6))));
        assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
        const held = await balance(u);
        assert.equal(held.available, 0);
        assert.equal(held.reserved, 6);
        await tx((db) => release(db, u.id, task[results.findIndex((r) => r.status === "fulfilled")]));
        assert.equal((await balance(u)).gift, 6);
      }
    });
    await t.test(
      "PY04 / E08 • $92.95 = $20 + $72.95, reject one cent over before, during and after settlement",
      async () => {
        const u = await user();
        await charge(await buy(u), "success", undefined, u);
        const { p, receipt } = await paidBox(u);
        const task = id();
        await tx((db) => reserve(db, u.id, task, 4));
        await tx((db) => settle(db, u.id, task));
        assert.equal((await balance(u)).available, 14);
        const requestBox = (amount: number) =>
          tx((db) => requestRefund(db, p, amount, "Approved item return", id()));
        const state = () => tx((db) => paymentState(db, p));
        const check = async (paidBack: number, held: number, available: number) => {
          const st = await state();
          assert.deepEqual(
            [st.amount, st.refunded, st.inFlight, st.amount - st.refunded - st.inFlight],
            [9295, paidBack, held, available],
          );
        };
        const excessive = /Refund exceeds/;
        await check(0, 0, 9295);
        await assert.rejects(requestBox(9296), excessive);
        const first = await requestBox(2000);
        await check(0, 2000, 7295);
        await decide(first, "success");
        await check(2000, 0, 7295);
        assert.equal((await state()).status, "partial");
        assert.equal((await balance(u)).gift, 2);
        await assert.rejects(requestBox(7296), excessive);
        const last = await requestBox(7295);
        await check(2000, 7295, 0);
        assert.equal((await balance(u)).frozen, 2);
        await decide(last, "pending");
        await check(2000, 7295, 0);
        await assert.rejects(requestBox(1), excessive);
        await fault(last, "query");
        await check(2000, 7295, 0);
        await fault(last, "resolve");
        await fault(last, "replay");
        await check(9295, 0, 0);
        assert.equal((await state()).status, "refunded");
        await assert.rejects(requestBox(1), excessive);
        await assert.rejects(
          sandboxCall("refund", { attempt: id(), receipt: receipt.id, amount: 1, result: "success" }),
        );
        const rows = await tx((db) =>
          db.query("select amount,state from money_refunds where receipt_id=$1 order by amount", [
            receipt.id,
          ]),
        );
        assert.deepEqual(rows.rows, [
          { amount: 2000, state: "succeeded" },
          { amount: 7295, state: "succeeded" },
        ]);
        for (const [attemptId, amount] of [
          [first, 2000],
          [last, 7295],
        ]) {
          const events = await sandboxCall<any[]>("lookup", { attempt: attemptId });
          assert.equal(events.length, 1);
          assert.deepEqual(
            [events[0].receipt, events[0].amount, events[0].status],
            [receipt.id, amount, "success"],
          );
        }
        assert.equal((await balance(u)).available, 12);
        assert.equal((await balance(u)).frozen, 0);
      },
    );
    await t.test(
      "CR01 • 5 credits at 4/6, account-specific offers and decline with a recoverable checkout",
      async () => {
        const u = await user(),
          other = await user();
        await tx((db) => grant(db, u.id, id(), "box", 5));
        const history = () => op("history", {}, u);
        const row = await history();
        assert.equal(row.available, 5);
        assert.equal(Math.floor(row.available / row.costs.portrait), 1);
        assert.equal(row.costs.stickers - row.available, 1);
        const p = await buy(u);
        const declined = await charge(p, "decline", undefined, u);
        assert.equal(declined.status, "open");
        assert.equal(declined.wallet.available, 5);
        assert.equal((await history()).payments[0].id, p);
        const customVersion = 813;
        await tx(async (db) => {
          await db.query(
            `insert into creative_versions(kind,version,recipe,approved) select kind,$1,recipe||'{"points":9}'::jsonb,true from creative_versions where kind='portrait' and version=1`,
            [customVersion],
          );
          await db.query(
            "update creative_skills set candidate=$1,audience=array[$2::text] where kind='portrait'",
            [customVersion, u.email],
          );
        });
        try {
          assert.equal((await history()).costs.portrait, 9);
          assert.equal((await op("history", {}, other)).costs.portrait, 4);
        } finally {
          await tx(async (db) => {
            await db.query("update creative_skills set candidate=null,audience='{}' where kind='portrait'");
            await db.query("delete from creative_versions where kind='portrait' and version=$1", [
              customVersion,
            ]);
          });
        }
      },
    );
    await t.test(
      "CR04 • daily rollup is atomic, quarantines one source, rechecks evidence before release",
      async () => {
        const u = await user(),
          purchase = await buy(u);
        await charge(purchase, "success", undefined, u);
        const unrelated = id();
        await tx((db) => grant(db, u.id, unrelated, "box", 6));
        const query = (sql: string, args: unknown[] = []) => tx((db) => db.query(sql, args));
        const tag = "ledger-" + purchase;
        const attempt = () =>
          op("resolve", { id: tag, memo: "Source issue and original movements verified." });
        const mark = () =>
          query("update money_batches set available=available-1,spent=spent+1 where id=$1", [purchase]);
        const active = async () =>
          !!(await query("select id from money_exceptions where id=$1 and closed_at is null", [tag]))
            .rowCount;
        const marks = () =>
          query(
            "select * from money_actions where action='money.daily' and object_id=to_char(now() at time zone 'UTC','YYYY-MM-DD')",
          );
        // The first tick earlier today already committed. Simulate the next startup
        // with only yesterday's marker in this isolated test database.
        await query(
          `update money_actions set id='ledger-day-1999-01-01',object_id='1999-01-01' where action='money.daily' and id='ledger-day-'||to_char(now() at time zone 'UTC','YYYY-MM-DD')`,
        );
        await mark();
        await Promise.all([moneyTick(), moneyTick()]);
        const daily = await marks();
        assert.equal(daily.rowCount, 1);
        const report = JSON.parse(daily.rows[0].reason);
        assert.equal(report.mismatches, 1);
        assert.ok(report.totals.credits.issued >= 12 && report.totals.box.issued >= 6);
        assert.equal(await active(), true);
        assert.equal((await balance(u)).available, 6);
        await assert.rejects(tx((db) => reserve(db, u.id, id(), 7)));
        await assert.rejects(op("resolve", { id: tag, memo: "not the owner" }, buyer));
        await assert.rejects(op("resolve", { id: tag, memo: "" }));
        const prior = (await query("select * from money_moves where batch_id=$1 order by serial", [purchase]))
          .rows;
        assert.equal(prior.length, 1);
        // An inconsistent source must not be "fixed" from incomplete evidence.
        await query("update money_batches set issued=issued+1,spent=spent+1 where id=$1", [purchase]);
        await assert.rejects(attempt(), /remains blocked/);
        assert.equal(await active(), true);
        await query("update money_batches set issued=issued-1,spent=spent-1 where id=$1", [purchase]);
        await attempt();
        await attempt();
        assert.equal(await active(), false);
        assert.equal((await balance(u)).available, 18);
        assert.deepEqual(
          (await query("select * from money_moves where batch_id=$1 order by serial", [purchase])).rows,
          prior,
        );
        assert.equal(
          (await query("select id from pp_audit where action='money.rebuild' and ref=$1", [purchase]))
            .rowCount,
          1,
        );
        await moneyTick();
        assert.equal((await marks()).rowCount, 1);
        assert.equal((await op("audit")).mismatches, 0);
        // Reopen the same batch during a refund. Closing the ledger case must not
        // lift the separate refund hold or affect the unrelated gift.
        const refund = await request(purchase, 1200, u);
        await query("update money_batches set frozen=frozen-1,spent=spent+1 where id=$1", [purchase]);
        assert.equal((await op("audit")).mismatches, 1);
        assert.equal(await active(), true);
        await attempt();
        assert.equal((await balance(u)).frozen, 12);
        assert.equal((await balance(u)).available, 6);
        await decide(refund, "decline");
        assert.equal((await balance(u)).available, 18);
        const task = id();
        await tx((db) => reserve(db, u.id, task, 18));
        await tx((db) => release(db, u.id, task));
        assert.equal((await op("audit")).mismatches, 0);
      },
    );
    await t.test("P09 • dispute, repeat statement and discrepancy review", async () => {
      const p = await charge(await buy());
      const before = await balance();
      await op("dispute", { id: p.accepted, decision: "open", memo: "Review" });
      await assert.rejects(request(p.id, 1200));
      await op("dispute", { id: p.accepted, decision: "won", memo: "Resolved" });
      assert.deepEqual(await balance(), before);
      const q = { day: new Date().toISOString().slice(0, 10), variant: "short" };
      const baseline = (await op("admin")).statements.length;
      assert.equal((await op("statement", q)).difference, 95);
      await op("statement", q);
      assert.equal((await op("admin")).statements.length, baseline + 1);
    });
    await t.test("P10 and E14 • paused checkout, original payment and refunds continue", async () => {
      const p = await buy(),
        held = await charge(p, "pending");
      await op("control", { kind: "credits", enabled: false });
      try {
        await assert.rejects(buy());
        await fault(held.attempts[0].id, "resolve");
        await decide(await request(p, 1200), "success");
        assert.equal((await read(p)).status, "refunded");
      } finally {
        await op("control", { kind: "credits", enabled: true });
      }
      await moneyTick();
      assert.equal((await op("audit")).mismatches, 0);
    });
  } finally {
    await stop();
  }
});
