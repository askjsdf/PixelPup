// Run only the local side of the comparison. No application .env files or persistent DB.
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { openEmbedded } from "../embedded.mjs";

process.chdir(fileURLToPath(new URL("../../../", import.meta.url)));
process.umask(0o077);
const root = mkdtempSync("/tmp/pixelpup-commerce-");
try {
  const scripts = ["core", "money", "creative", "commerce"].map((name) => "scripts/system/" + name + ".sql");
  const close = await openEmbedded(root, scripts, true);
  try {
    const child = spawn(process.execPath, ["--import", "tsx", "scripts/system/commerce-lab/core.test.ts"], {
      stdio: "inherit",
      env: {
        PATH: process.env.PATH,
        HOME: root,
        TMPDIR: root,
        NODE_ENV: "test",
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
