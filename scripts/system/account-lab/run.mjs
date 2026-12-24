import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "pp-account-sdk-"));
try {
  for (const file of ["package.json", "package-lock.json", "account.test.mjs"]) {
    fs.copyFileSync(new URL(file, import.meta.url), path.join(scratch, file));
  }
  const packages = JSON.parse(fs.readFileSync(path.join(scratch, "package-lock.json"))).packages;
  for (const [file, pkg] of Object.entries(packages)) {
    if (file) assert(pkg.resolved.startsWith("https://registry.npmjs.org/") && pkg.integrity);
  }
  const env = { HOME: scratch, TMPDIR: scratch, PATH: process.env.PATH };
  const options = { cwd: scratch, stdio: "inherit", timeout: 120000 };
  const cache = process.env.npm_config_cache || path.join(scratch, "cache");
  execFileSync(
    "npm",
    [
      "ci",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--registry=https://registry.npmjs.org",
      "--cache",
      cache,
      ...(process.argv.includes("--offline") ? ["--offline"] : []),
    ],
    { ...options, env: { ...env, npm_config_update_notifier: "false", npm_config_fetch_retries: "1" } },
  );
  execFileSync(process.execPath, ["--test", "account.test.mjs"], { ...options, env });
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
