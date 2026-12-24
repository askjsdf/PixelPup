import test from "node:test";
import assert from "node:assert/strict";
import { inspect, isolateLocal } from "./environment.mjs";
const staging = { PP_MODE:"staging", PP_DATABASE_URL:"postgresql://stub:stub@db.invalid/pp_sandbox_fixture?sslmode=verify-full",
  PP_S3_BUCKET:"test-sandbox", PP_S3_ENDPOINT:"https://bucket.invalid", PP_S3_KEY:"stub", PP_S3_SECRET:"stub" };
test("no local provider inherits the legacy configuration", () => {
  const env = { DEEPSEEK_API_KEY:"stub", CAPTAIN_AI:"1", PP_S3_BUCKET:"x", PIXELPUP_IMAGE_ENABLED:"1" };
  isolateLocal(env);
  assert.equal(env.DEEPSEEK_API_KEY + env.PP_S3_BUCKET + env.PIXELPUP_IMAGE_ENABLED, "");
  assert.equal(env.CAPTAIN_AI, "0");
  assert.equal(inspect(env).payment, "simulator");
  assert.throws(() => isolateLocal({ PP_EXTERNAL_SERVICES:"explicit" }));
});
test("staging can check only sandbox infrastructure, never serve", () => {
  assert.equal(inspect(staging, "probe").serve, false);
  assert.throws(() => isolateLocal({...staging}));
  for(const kv of [{PP_S3_BUCKET:"live"}, {PP_S3_ENDPOINT:"http://s.invalid"}, {PP_DATABASE_URL:"postgresql://db.invalid/live"},
    {PP_TEST:"1"},{PP_SIMULATOR_KEY:"stub"},{PP_IDENTITY:"test"}])
    assert.throws(() => inspect({...staging,...kv},"probe"));
});
test("production denies test identities, test credentials and simulator separately", () => {
  for(const kv of [{}, {PP_IDENTITY:"test"}, {PP_PAYMENT:"simulator"}, {PP_STAFF_KEY:"stub"}, {PP_SIMULATOR_KEY:"stub"}])
    assert.throws(() => inspect({PP_MODE:"production",...kv}), /disabled|Unsafe|refused/);
  for(const k of ["PP_SEND_MAIL","PP_LIVE_PAYMENT","PP_FACTORY","PP_PRINT","PP_REAL_AI"])
    assert.throws(() => inspect({[k]:"1"}));
  assert.throws(() => inspect({PP_MODE:"__proto__"}));
});
