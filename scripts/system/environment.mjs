// Only the local rehearsal has an application launcher. Staging is a private
// infrastructure probe until an independent login and payment policy exist.
import assert from "node:assert/strict";
export const profiles = Object.freeze({
  local: { identity: "test", payment: "simulator", files: "disk", database: "local", serve: true },
  staging: { identity: "disabled", payment: "disabled", files: "sandbox", database: "isolated", serve: false },
  production: { identity: "disabled", payment: "disabled", files: "disabled", database: "disabled", serve: false },
});
export function inspect(env, purpose = "serve") {
  const mode = env.PP_MODE || "local";
  assert(Object.hasOwn(profiles, mode), "Unknown system profile");
  const profile = profiles[mode];
  for (const key of ["identity", "payment", "files", "database"]) {
    const value = env["PP_" + key.toUpperCase()];
    if (value && value !== profile[key]) throw Error("Unsafe " + key + " for " + mode);
  }
  if (["PP_SEND_MAIL", "PP_LIVE_PAYMENT", "PP_FACTORY", "PP_PRINT", "PP_REAL_AI"].some(
      k => env[k] && env[k] !== "0")) throw Error("External actions are locked in S1");
  if (mode !== "local" && (env.PP_TEST || env.PP_CHECK_ID || env.PP_DATA_DIR ||
      env.PP_SIMULATOR_KEY || env.PP_STAFF_KEY || env.PP_EXTERNAL_SERVICES ||
      env.PIXELPUP_IMAGE_ENABLED === "1" || env.CAPTAIN_AI === "1"))
    throw Error("Private rehearsal settings refused");
  if (mode === "production") throw Error("Production disabled until release approval");
  if (purpose === "serve" && !profile.serve) throw Error("Serving disabled for this profile");
  if (purpose === "probe" && mode !== "staging") throw Error("Isolated staging required");
  if (mode === "staging") {
    let db, bucket;
    try {
      db = new URL(env.PP_DATABASE_URL);
      bucket = new URL(env.PP_S3_ENDPOINT);
    } catch { throw Error("Missing staging infrastructure"); }
    assert(db.protocol === "postgresql:" && /^\/pp_sandbox_[a-z0-9_]+$/.test(db.pathname)
      && db.search === "?sslmode=verify-full" && !!db.password && !!db.username && !db.hash,
    "Dedicated staging database with verified TLS required");
    assert(bucket.protocol === "https:" && !bucket.username && !bucket.password
      && bucket.href === bucket.origin + "/" && /^[a-z0-9-]+-sandbox$/.test(env.PP_S3_BUCKET || "")
      && !!env.PP_S3_KEY && !!env.PP_S3_SECRET, "Dedicated sandbox bucket required");
  }
  return { mode, ...profile };
}
export function isolateLocal(env) {
  inspect(env);
  if (env.PP_EXTERNAL_SERVICES) throw Error("Use the separate staging probe for external storage");
  Object.assign(env, { PP_MODE: "local", CAPTAIN_AI: "0", DEEPSEEK_API_KEY: "", NEXT_TELEMETRY_DISABLED: "1",
    PP_EXTERNAL_SERVICES: "", PP_SEND_MAIL: "0", PP_LIVE_PAYMENT: "0", PP_FACTORY: "0", PP_PRINT: "0", PP_REAL_AI: "0" });
  // Empty values also prevent Next loading provider secrets from a legacy .env.local.
  for (const k of ["PIXELPUP_IMAGE_ENABLED", "PIXELPUP_IMAGE_KEY", "PIXELPUP_IMAGE_MODEL",
    "PIXELPUP_IMAGE_ACCOUNTS", "PP_S3_BUCKET", "PP_S3_ENDPOINT", "PP_S3_KEY", "PP_S3_SECRET",
    "PP_S3_REGION", ...Object.keys(env).filter(k => /^(PP_S3_|PIXELPUP_IMAGE_)/.test(k))]) env[k] = "";
}
