import assert from "node:assert/strict";
import type { NextApiRequest, NextApiResponse } from "next";
import asset from "../../src/pages/api/asset";
import { staffCookie, staffLogin, staffRoster } from "../../src/server/system/staff";
import { credentials } from "./staff-fixture.mjs";
import { tx } from "../../src/server/system/db";

// Exercise the actual HTTP handler on a released package, not just the menu.
// A tab can still hold an old URL and a previously valid staff cookie.
export async function verifyStaffExport(production: string, expected: Buffer) {
  const owner = await staffLogin(await credentials("owner@pixelpup.test"));
  const factory = await staffLogin(await credentials("factory@pixelpup.test"));
  async function download() {
    const req = {
      method: "GET",
      headers: { host: "127.0.0.1" },
      query: { production },
      cookies: { [staffCookie]: factory.session },
    } as unknown as NextApiRequest;
    let status = 0,
      bytes: Buffer | undefined;
    const res = {
      setHeader() {
        return this;
      },
      status(code: number) {
        status = code;
        return this;
      },
      send(data: Buffer) {
        bytes = data;
      },
      end() {},
    } as unknown as NextApiResponse;
    await asset(req, res);
    return { status, bytes };
  }
  const current = await download();
  assert.equal(current.status, 200);
  assert.ok(current.bytes?.equals(expected));
  await tx((db) =>
    db.query("update pp_staff_sessions set verified_at=now()-interval '10 min' where user_id=$1", [
      factory.user.id,
    ]),
  );
  assert.deepEqual(await download(), { status: 428, bytes: undefined });
  await tx((db) =>
    db.query("update pp_staff_sessions set verified_at=now() where user_id=$1", [factory.user.id]),
  );
  for (const enabled of [false, true]) {
    await staffRoster(owner.user, { email: factory.user.email, enabled });
    assert.deepEqual(await download(), { status: 401, bytes: undefined });
  }
}
