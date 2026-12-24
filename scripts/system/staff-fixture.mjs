// Synthetic fixtures for the disposable local test directory only.
import assert from "node:assert/strict";
import { authenticator, enrol, readFactor, staffRole } from "../../src/server/system/staff-factor.mjs";
export async function credentials(email) {
  assert.equal(process.env.PP_TEST, "1");
  const root = process.env.PP_DATA_DIR;
  assert(root && /\/runs\/[a-f0-9]{10}$/.test(root));
  const name = staffRole(email);
  const { password } = await enrol(root, name);
  const factor = readFactor(root, name);
  const next = (offset = 0) => authenticator(factor.seed, Math.floor(Date.now() / 30000) + offset);
  return { email, password, code: next(), next };
}
