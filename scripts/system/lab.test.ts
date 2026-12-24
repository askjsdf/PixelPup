import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initialCatalog } from "../../src/server/system/catalog";
import { checkPhoto } from "../../src/lib/lab/photo";
import {
  bandana, bandanaSVG, blank, design, picture, restoreProject, sample, suggest, type Project,
} from "../../src/lib/lab/project";

test("S1.6 · pinned sample and bandana template match the storefront", () => {
  assert.deepEqual(bandana, initialCatalog.skus.find(s => s.key === bandana.key));
  for (const path of Object.values(sample)) {
    const bytes = readFileSync("public" + path);
    checkPhoto("image/webp", bytes.length, bytes.subarray(0, 12));
  }
});
test("A1.5 · choose a photo or a bandana first, reuse artwork and come back to the same draft", () => {
  assert.equal(suggest(blank).action, "create");
  const first: Project = { ...blank, source: "photo" };
  const second: Project = { ...blank, target: "bandana" };
  assert.equal(first.target, null);
  assert.equal(suggest(first).action, "reuse");
  assert.equal(suggest(second).action, "create");
  const one: Project = { ...first, target: "bandana" };
  const two: Project = { ...second, source: "photo" };
  assert.equal(bandanaSVG(one), bandanaSVG(two));
  assert.equal(design(one).tier, "");
  const art: Project = { ...one, source: "art", placement: { x: -5, y: 11, scale: 157 } };
  assert.equal(suggest(art).action, "reuse");
  assert.equal(picture(art), sample.art);
  const restored = restoreProject(JSON.stringify({ ...art, target: null }));
  assert.equal(restored.target, null);
  assert.equal(bandanaSVG({ ...restored, target: "bandana" }), bandanaSVG(art));
  assert.equal(picture({ ...restored, source: "photo" }), sample.photo);
});
test("A1.5 · uploaded photos are isolated from sample art and can be restored", () => {
  const local = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
  const saved: Project = { ...blank, source: "local", local };
  assert.equal(picture(restoreProject(JSON.stringify(saved))), local);
  assert.equal(suggest(saved).action, "reuse");
  assert.equal(picture({ ...saved, source: "art" }), sample.art);
  assert.ok(!bandanaSVG({ ...saved, source: "art" }).includes(local));
  assert.equal(restoreProject(null).local, "");
});
test("S1.6 · reject non-raster uploads and untrusted URLs, clamp stale inputs", () => {
  assert.throws(() => checkPhoto("image/png", 5, new TextEncoder().encode("<svg>")));
  assert.throws(() => checkPhoto("image/jpeg", 15_000_000, Uint8Array.from([255, 216, 255])));
  for (const local of ["https://example.invalid/pic.jpg", "data:image/svg+xml,<svg/>", '"/><script>']) {
    const test = restoreProject(JSON.stringify({ ...blank, source: "local", local }));
    assert.equal(picture(test), "");
    assert.equal(suggest(test).action, "create");
    assert.ok(!bandanaSVG(test).includes(local));
  }
  assert.deepEqual(restoreProject("not JSON"), blank);
  assert.deepEqual(restoreProject('{"version":2}'), blank);
  assert.deepEqual(restoreProject(JSON.stringify({ ...blank, placement: { x: -99, y: 99, scale: 300 } })).placement,
    { x: -12, y: 12, scale: 220 });
});
