// Deliberately use an archived baseline, never the working tree's env or DB.
// Run from an installed temporary copy of this lab. See README.md.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const baseline = "cd8873abc1573b1109087330e1b74712bee40d81";
if (!process.argv[2]) throw Error("Provide the absolute path to the PixelPup web repository");
const source = path.resolve(process.argv[2]);
const lab = fileURLToPath(new URL(".", import.meta.url));
const root = fs.mkdtempSync(path.join(tmpdir(), "pixelpup-agent-next-"));
const cwd = path.join(root, "web");
const env = {
  PATH: process.env.PATH, HOME: root, TMPDIR: root, NEXT_TELEMETRY_DISABLED: "1",
  npm_config_offline: "true", npm_config_audit: "false", npm_config_fund: "false",
};
function run(cmd, args, directory = cwd) {
  if (cmd === "npm" && args[1] === "system:smoke") {
    const stdout = execFileSync(cmd, args, { cwd: directory, env, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
    process.stdout.write(stdout);
    for (const route of ["direct", "sdk"]) {
      assert.ok(stdout.includes("Worker: " + route + " fixture dispatch OK"), "Worker probe missing: " + route);
    }
    return;
  }
  execFileSync(cmd, args, { cwd: directory, env, stdio: "inherit" });
}
function copy(from, to) {
  fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE });
}
try {
  fs.mkdirSync(cwd);
  const archive = path.join(root, "baseline.tar");
  run("git", ["archive", "--format=tar", "--output", archive, baseline], source);
  run("tar", ["-xf", archive]);
  copy(path.join(source, "node_modules"), path.join(cwd, "node_modules"));
  const scripts = path.join(cwd, "scripts", "system");
  copy(lab, path.join(scripts, "agent-lab"));
  for (const name of ["next-smoke.mjs", "local.mjs"]) {
    const file = path.join(scripts, name);
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replaceAll("3021", "32261"));
  }
  fs.appendFileSync(path.join(scripts, "worker.ts"),
    '\nvoid import("./agent-lab/worker-probe.mjs").catch(error => { console.error(error); process.exit(1); });\n');
  for (const command of ["typecheck", "system:build", "system:smoke", "build:static"]) {
    run("npm", ["run", command]);
  }
  assert.ok(fs.existsSync(path.join(cwd, "out/index.html")));
  for (const dir of ["out", ".next-system/static"]) {
    const base = path.join(cwd, dir);
    for (const file of fs.readdirSync(base, { recursive: true })) {
      if (!/\.(?:html|js|json|txt)$/.test(file)) continue;
      assert.doesNotMatch(fs.readFileSync(path.join(base, file), "utf8"),
        /pixelpup-fixture\.invalid|offline-fixture|agent-lab|@ai-sdk\/openai/, file);
    }
  }
  console.log("Next build, standalone worker and static bundle checks passed.");
} finally {
  // local.mjs also creates an empty socket directory outside the copy.
  const privateDir = path.join(fs.realpathSync(root), "web", ".local-system");
  const socket = "/tmp/pp-" + createHash("sha256").update(privateDir).digest("hex").slice(0, 12);
  try { fs.rmdirSync(socket); } catch (e) { if (e.code !== "ENOENT") console.warn(e.code); }
  fs.rmSync(root, { recursive: true, force: true });
}
