// Install only the isolated candidate, never in the PixelPup app. No app DB or .env is used.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const [major, minor] = process.versions.node.split(".").map(Number);
assert.ok((major === 22 && minor >= 13) || major === 24 || major >= 26,
  "Use Node 24.24.0 for this isolated Uppy probe. The app runtime is unchanged.");
const registry = "https://registry.npmjs.org";
const read = file => JSON.parse(readFileSync(file, "utf8"));
const locked = read(new URL("package-lock.json", import.meta.url)).packages;
const deps = Object.entries(locked).filter(([key])=>key);
const target = { "@uppy/core":"6.4.0", "@uppy/tus":"6.0.2", "@tus/server":"2.4.7", "@tus/file-store":"2.1.2" };
for (const [key, pkg] of deps) {
  assert.ok(key.startsWith("node_modules/") && !key.includes(".."));
  assert.equal(new URL(pkg.resolved).origin, registry);
  assert.match(pkg.integrity, /^sha512-[a-zA-Z0-9+/]+=*$/);
}
for (const [name, version] of Object.entries(target)) {
  const pkg = locked["node_modules/" + name];
  assert.equal(pkg.version, version);
  assert.equal(pkg.license, "MIT");
}
process.umask(0o077);
const cwd = mkdtempSync(join(tmpdir(), "pixelpup-uppy-"));
try {
  for (const name of ["package.json","package-lock.json","probe.mjs"])
    copyFileSync(new URL(name, import.meta.url),join(cwd,name));
  execFileSync("npm",["ci","--ignore-scripts","--no-audit","--no-fund","--include=dev","--registry="+registry],{
    cwd, stdio:"inherit", timeout:180_000,
  });
  for (const [key, pkg] of deps) {
    const installed = read(join(cwd,key,"package.json"));
    assert.equal(installed.version, pkg.version, key);
    assert.equal(installed.name, key.split("node_modules/").at(-1));
  }
  console.log(process.version, deps.length, "packages checked,", deps.filter(([,v])=>!v.dev).length, "client-side dependency entries");
  execFileSync(process.execPath,["probe.mjs"],{
    cwd, stdio:"inherit", timeout:30_000,
    env:{ PATH:process.env.PATH, HOME:cwd, TMPDIR:cwd, NODE_ENV:"test" },
  });
} finally {
  rmSync(cwd,{recursive:true,force:true});
}
