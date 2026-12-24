// A failed or missing action prevents the five-action median. These are never human timings.
const { performance } = require("node:perf_hooks");
const assert = require("node:assert/strict");
const actions = ["stop", "publish", "lookup", "refund", "reissue"];
const median = (values) => values.length === 3 && values.every(Number.isFinite)
  ? [...values].sort((a, b) => a - b)[1] : null;
module.exports = function timers(engine) {
  const rounds = [];
  return {
    round() {
      const row = {};
      rounds.push(row);
      return async (action, work) => {
        assert.ok(actions.includes(action) && !(action in row));
        const start = performance.now();
        const completed = await work();
        row[action] = completed === false ? null : +(performance.now() - start).toFixed(2);
      };
    },
    report() {
      assert.equal(rounds.length, 3);
      for (const row of rounds) {
        assert.deepEqual(Object.keys(row), actions);
        const values = Object.values(row);
        row.total = values.every(Number.isFinite) ? +values.reduce((a, b) => a + b).toFixed(2) : null;
      }
      const medians = Object.fromEntries([...actions, "total"].map((k) => [k, median(rounds.map((r) => r[k]))]));
      console.log(JSON.stringify({ engine, kind: "automated-ms", rounds, medians, operatorTimings: null }));
    },
  };
};
