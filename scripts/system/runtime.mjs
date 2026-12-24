import fs from "node:fs";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import sharp from "sharp";
import assert from "node:assert/strict";
const digest = data => createHash("sha256").update(data).digest("hex");
const read = file => JSON.parse(fs.readFileSync(file, "utf8"));
const files = dir => Object.fromEntries(fs.readdirSync(dir).filter(f=>f.endsWith(".woff2")).sort()
  .map(f => [f,digest(fs.readFileSync(dir + "/" + f))]));
const lock = read("package-lock.json").packages;
const manifest = read("package.json");
for(const k of ["dependencies","devDependencies"])
  assert(isDeepStrictEqual(manifest[k], lock[""][k]), "Manifest differs from dependency lock");
let installed = 0;
for (const [dir,pkg] of Object.entries(lock)) {
  if(!dir) continue;
  const packageFile = dir + "/package.json";
  if(pkg.optional && !fs.existsSync(packageFile)) continue;
  assert(pkg.inBundle || (pkg.integrity && pkg.resolved.startsWith("https://registry.npmjs.org/")), "Check package source: " + dir);
  assert.equal(read(packageFile).version, pkg.version, "Package version differs: " + dir);
  installed++;
}
const graphic = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="340" height="65"><text y="45" font-family="DejaVu Sans,Helvetica,Arial,sans-serif" font-weight="bold" font-size="36">PixelPup • 0123</text></svg>');
const pixels = await sharp(graphic).ensureAlpha().raw().toBuffer();
assert(pixels.some(x => x), "Server text rendering unavailable");
const snapshot = { node:fs.readFileSync(".nvmrc","utf8").trim(), lock:digest(fs.readFileSync("package-lock.json")),
  packages:Object.fromEntries(["next","react","react-dom","three","sharp"].map(p=>[p,lock["node_modules/"+p].version])),
  fonts:files("public/fonts"), raster:digest(pixels), render:sharp.versions };
const target = "scripts/system/runtime-lock.json";
if(process.argv.includes("--record")) {
  assert.equal(snapshot.node, process.versions.node);
  fs.writeFileSync(target, JSON.stringify(snapshot,null,2)+"\n",{flag:"wx"});
} else {
  const baseline = read(target);
  for (const k of Object.keys(snapshot))
    assert(isDeepStrictEqual(snapshot[k],baseline[k]), "Review runtime drift: " + k);
  // Explicit compatibility job only. Regular builds keep the recorded runtime.
  const version = process.argv.includes("--candidate-24") ? "24.24.0" : snapshot.node;
  assert.equal(process.versions.node, version, "Node differs from the selected runtime");
}
console.log("Runtime verified", process.version, installed, "packages,", Object.keys(snapshot.fonts).length, "fonts + Sharp raster");
