import { test } from "node:test";
import assert from "node:assert/strict";
import {
  staffAction,
  staffLogin,
  staffLogout,
  staffRoster,
  staffSession,
} from "../../src/server/system/staff";
import { authenticator, enrol } from "../../src/server/system/staff-factor.mjs";
import { who, challenge, verify, logout } from "../../src/server/system/identity";
import { root, tx } from "../../src/server/system/db";
import { credentials } from "./staff-fixture.mjs";

test("S2.2 • isolated staff membership and MFA", async (t) => {
  assert.equal(process.env.PP_TEST, "1");
  const owner = await credentials("owner@pixelpup.test");
  const creator = await credentials("creator@pixelpup.test");
  const operator = await credentials("operator@pixelpup.test");
  await t.test("Authenticator works with the standard 59-second test vector", () => {
    assert.equal(authenticator(Buffer.from("12345678901234567890").toString("hex"), 1), "287082");
  });
  await t.test(
    "No shared key, shopper OTP, wrong account password, stale or absent second factor",
    async () => {
      await assert.rejects(challenge(owner.email));
      await assert.rejects(staffLogin({ ...owner, password: operator.password }));
      await assert.rejects(staffLogin({ ...owner, code: undefined }));
      await assert.rejects(staffLogin({ ...owner, code: owner.next(-5) }));
      await assert.rejects(staffLogin({ ...owner, password: undefined, key: "legacy" }));
    },
  );
  const buyerChallenge = await challenge("member@example.test");
  const buyer = await verify({ ...buyerChallenge, code: buyerChallenge.inbox });
  const alice = await staffLogin({ ...owner, code: owner.next() });
  const bob = await staffLogin({ ...creator, code: creator.next() });
  await t.test("Strict session separation, no staff access to private buyer operations", async () => {
    assert.equal(await who(alice.session), null);
    assert.equal(await staffSession(buyer.session), null);
    assert.equal((await staffSession(alice.session, true))?.user.role, "owner");
    for (const op of [
      "photo.add",
      "project.save",
      "pet.save",
      "creative.start",
      "commerce.sign",
      "money.history",
    ])
      assert.throws(() => staffAction(op));
    for (const op of [
      "staff.setEnabled",
      "money.adjust",
      "money.statement",
      "commerce.act",
      "commerce.shipping",
      "creative.proof",
      "ops.post",
      "ops.replyAccess",
    ])
      assert.equal(staffAction(op), true);
    await staffLogout(bob.session);
    assert.equal((await who(buyer.session))?.id, buyer.user.id);
    await logout(buyer.session);
    assert.equal((await staffSession(alice.session))?.user.role, "owner");
    assert.equal(await staffSession(bob.session), null);
  });
  await t.test("One successful login when two tabs submit the same code", async () => {
    const payload = { ...operator, code: operator.next() };
    const attempts = await Promise.allSettled([staffLogin(payload), staffLogin(payload)]);
    assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
    const ok = attempts.find((r) => r.status === "fulfilled");
    assert.ok(ok?.status === "fulfilled");
    const other = ok.value.user;
    await assert.rejects(staffRoster(other));
    await assert.rejects(staffRoster(alice.user, { email: owner.email, enabled: false }));
    await staffRoster(alice.user, { email: other.email, enabled: false });
    assert.equal(await staffSession(ok.value.session), null);
    await assert.rejects(staffLogin({ ...operator, code: operator.next(1) }));
    await staffRoster(alice.user, { email: other.email, enabled: true });
    assert.equal(await staffSession(ok.value.session), null);
    assert.equal((await staffLogin({ ...operator, code: operator.next(1) })).user.id, other.id);
  });
  await t.test("Recheck at ten minutes rotates the session and never replays an action", async () => {
    await tx((db) =>
      db.query("update pp_staff_sessions set verified_at=now()-interval '10 minutes' where user_id=$1", [
        alice.user.id,
      ]),
    );
    assert.ok(await staffSession(alice.session));
    await assert.rejects(staffSession(alice.session, true), { status: 428 });
    await assert.rejects(staffLogin({ ...creator, code: creator.next(1) }, alice.session, alice.user));
    const latest = await staffLogin({ ...owner, code: owner.next(1) }, alice.session, alice.user);
    assert.equal(await staffSession(alice.session), null);
    assert.equal((await staffSession(latest.session, true))?.user.id, alice.user.id);
    await enrol(root, "owner", true);
    assert.equal(await staffSession(latest.session), null);
  });
});
