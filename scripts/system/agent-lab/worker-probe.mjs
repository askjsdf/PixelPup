// Imported only by the worker in the disposable Next compatibility copy.
import assert from "node:assert/strict";
import { decide, example } from "#decision";
import { fixture, redraw } from "#fixture";

for (const route of ["direct", "sdk"]) {
  let requests = 0;
  const executed = [];
  const result = await decide(route, () => example,
    fixture([redraw], () => requests++), proposal => executed.push(proposal));
  assert.equal(result, "redraw");
  assert.equal(requests, 1);
  assert.deepEqual(executed, [{ name: "redraw", args: { slot: 3 } }]);
  console.log("Worker:", route, "fixture dispatch OK");
}
