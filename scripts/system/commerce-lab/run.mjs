// Independent local and Vendure runs. No application .env files or persistent DB.
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { openEmbedded } from "../embedded.mjs";

process.chdir(fileURLToPath(new URL("../../../", import.meta.url)));
process.umask(0o077);
if (process.argv.length > 3 || (process.argv[2] && process.argv[2] !== "--vendure"))
  throw Error("Use --vendure for the isolated candidate, or no arguments for the local run.");
const candidate = process.argv[2] === "--vendure";
const root = mkdtempSync("/tmp/pixelpup-commerce-");
try {
  if (candidate) {
    for (const file of ["package.json", "package-lock.json"])
      copyFileSync(new URL("./vendure/" + file, import.meta.url), join(root, file));
    execFileSync("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund", "--registry=https://registry.npmjs.org"], {
      cwd: root, stdio: "inherit",
    });
  }
  const scripts = ["core", "money", "creative", "commerce"].map((name) => "scripts/system/" + name + ".sql");
  const close = await openEmbedded(root, scripts, true);
  try {
    const file = candidate ? "vendure/check.cjs" : "core.test.ts";
    const child = spawn(process.execPath, ["--import", "tsx", "scripts/system/commerce-lab/" + file], {
      stdio: "inherit",
      env: {
        PATH: process.env.PATH,
        HOME: root,
        TMPDIR: root,
        NODE_ENV: "test",
        VENDURE_DISABLE_TELEMETRY: "1",
        PP_TEST: "1",
        PP_MODE: "local",
        PP_DATA_DIR: root,
        PP_DATABASE_URL: process.env.PP_DATABASE_URL,
      },
    });
    const [code] = await once(child, "exit");
    process.exitCode = code ?? 1;
  } finally {
    await close();
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
