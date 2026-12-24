// This comparison must fail closed if the local cache contains an older SDK.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const json = name => JSON.parse(read(name));
const { packages } = json("package-lock.json");
const expected = { ai: "7.1.20", "@ai-sdk/openai": "4.0.143", zod: "4.6.7" };
assert.deepEqual(json("package.json").dependencies, expected);
assert.deepEqual(packages[""].dependencies, expected);
const versions = new Set();
for (const [path, pinned] of Object.entries(packages)) {
  if (!path || pinned.dev) continue;
  const installed = json(path + "/package.json");
  assert.equal(new URL(pinned.resolved).origin, "https://registry.npmjs.org");
  assert.match(pinned.integrity, /^sha512-[a-zA-Z0-9+/]+=*$/);
  assert.equal(installed.name, path.split("node_modules/").at(-1));
  assert.equal(installed.version, pinned.version, path);
  assert.ok(installed.license && installed.license === pinned.license, path + " license");
  versions.add(installed.name + "@" + installed.version);
}
for (const [name, version] of Object.entries(expected)) {
  const dir = "node_modules/" + name;
  assert.equal(packages[dir].version, version);
  assert.equal(packages[dir].license, name === "zod" ? "MIT" : "Apache-2.0");
  assert.match(read(dir + "/LICENSE"), name === "zod" ? /MIT License/i : /Apache License, Version 2\.0/i);
  console.log(name, version, packages[dir].license);
}
console.log(process.version, versions.size, "distinct runtime package versions");
