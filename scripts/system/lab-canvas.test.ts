import test from "node:test";
import assert from "node:assert/strict";
import { initialCatalog } from "../../src/server/system/catalog";
import { boxChange, facesOf, geometry, proofSVG, type Preset } from "../../src/server/system/commerceLayout";
import { normalize } from "../../src/server/system/commercePrint";
import {
  bandanaSVG, blank, centered, design, face, frame, picture, restoreProject, type Project,
} from "../../src/lib/lab/project";
import { drag, hint, position, same, sheetHeight, sheetWidth } from "../../src/lib/lab/composition";

const inputs = [-12, -6, 0, 6, 12];
const scales = [100, 150, 220];
const placements = inputs.flatMap(x => inputs.flatMap(y => scales.map(scale => ({ x, y, scale }))));
const presets: Preset[] = ["core", "deluxe"].map(tier => {
  const box = initialCatalog.boxes.find(item => item.tier === tier)!;
  return { box, skus: initialCatalog.skus.filter(s => box.items.includes(s.key)) };
});
const [core, deluxe] = presets;
const closeTo = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, a + " != " + b);

test("A1.8 · standalone preview needs no box, commerce validation still rejects a missing tier", () => {
  const p: Project = { ...blank, target: "bandana", source: "art" };
  assert.ok(bandanaSVG(p).includes(picture(p)));
  assert.throws(() => normalize(design(p), core), /Choose an available box color/);
  assert.equal(new Set(placements.map(p => JSON.stringify(p))).size, 75);
});
for (const placement of placements) {
  test("A1.8 · art orientation and projection at " + JSON.stringify(placement), () => {
    const first: Project = { ...blank, target: "bandana", source: "art", placement };
    const stored = restoreProject(JSON.stringify({ ...first, target: null }));
    const draft: Project = { ...stored, target: "bandana" };
    assert.deepEqual(draft, first);
    const body = design(draft);
    const inCore = normalize({ ...body, tier: "core", color: core.box.colors[0] }, core);
    const inDeluxe = normalize(boxChange(inCore, core, deluxe).next, deluxe);
    const proof = bandanaSVG(first);
    for (const [index, normalized] of [inCore, inDeluxe].entries()) {
      const side = facesOf(presets[index].skus).find(f => f.key === face.key)!;
      assert.deepEqual(normalized.faces[side.key], body.faces[face.key]);
      assert.equal(proofSVG(side, normalized, "", picture(draft)), proof);
    }
    // Verify the live canvas independently of the serialized production SVG.
    const live = position(placement);
    const stock = geometry(face, inCore);
    assert.ok(proof.includes('xlink:href="' + picture(draft) + '"'));
    assert.ok(!proof.match(/(?:rotate|matrix|scale\(-|skew)/));
    closeTo(live.x, stock.cx);
    closeTo(live.y, stock.cy);
    closeTo(live.size, stock.size * placement.scale / 100);
    for (const width of [320, 390, 1366]) {
      const unit = frame.size / 100 * width / sheetWidth;
      const moved = drag({ ...centered, scale: placement.scale }, width,
        [{ x: 100, y: 80 }], [{ x: 100 + unit * placement.x, y: 80 + unit * placement.y }]);
      assert.deepEqual(moved, placement);
      const height = width * sheetHeight / sheetWidth;
      closeTo(parseFloat(live.left) * width / 100, (stock.cx + stock.b) * width / sheetWidth);
      closeTo(parseFloat(live.top) * height / 100, (stock.cy + stock.b) * height / sheetHeight);
    }
  });
}
test("S1.9 · pinch, bounded drag, unsupported commands and selecting a portrait are local", () => {
  const origin = { x: 0, y: 0 };
  const pinch = (n: number) => drag(centered, 350, [origin, { x: 20, y: 0 }], [origin, { x: n, y: 0 }]);
  assert.equal(pinch(30).scale, 150);
  assert.equal(pinch(2).scale, 100);
  assert.equal(pinch(300).scale, 220);
  assert.deepEqual(drag(centered, 320, [origin], [{ x: -500, y: 400 }]), { x: -12, y: 12, scale: 100 });
  assert.deepEqual(drag(centered, 0, [origin], [origin]), centered);
  const big = hint("bigger", centered).next;
  assert.equal(big.scale, 120);
  assert.deepEqual(hint("move left", big).next, { x: -6, y: 0, scale: 120 });
  assert.deepEqual(hint("居中", { x: 8, y: -5, scale: 120 }).next, big);
  assert.ok(same(hint("reset", big).next, centered));
  assert.ok(same(hint("send a picture to the cloud", big).next, big));
});
