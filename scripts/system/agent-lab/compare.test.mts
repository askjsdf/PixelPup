import { outbound } from "#offline";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { decide, example, type Adapter, type Grant, type Proposal } from "#decision";
import { call, fixture, redraw, type Reply } from "#fixture";

type Scenario = {
  title: string; grant?: Partial<Grant>; replies: Reply[]; staleDuringCall?: boolean;
  expected?: string; skipModel?: boolean;
};
const story = call("storyboard");
const audition = call("audition");
const caption = call("typeset", { slot: 3, text: "Catch!" });
const cases: Scenario[] = [
  { title: "empty input asks for a photo", grant: { intent: null, hasPhoto: false, hasRole: false },
    replies: [call("askForPhoto")], expected: "needs-photo" },
  { title: "photo without a role", grant: { intent: "stickers", hasRole: false },
    replies: [audition], expected: "audition" },
  { title: "existing character skips audition", grant: { intent: "stickers" }, replies: [story], expected: "storyboard" },
  { title: "existing character cannot re-audition", grant: { intent: "stickers" }, replies: [audition] },
  { title: "redraw slot 3 only", replies: [redraw], expected: "redraw" },
  { title: "typeset with zero images available", grant: { intent: "caption", imagesLeft: 0 },
    replies: [caption], expected: "typeset" },
  { title: "caption cannot trigger redraw", grant: { intent: "caption" }, replies: [redraw] },
  { title: "unapproved caption", grant: { intent: "caption", caption: "Fetch!" }, replies: [caption] },
  { title: "wrong slot", replies: [call("redraw", { slot: 4 })] },
  { title: "out of bounds", grant: { slot: 7 }, replies: [call("redraw", { slot: 7 })] },
  { title: "unexpected argument", replies: [call("redraw", { slot: 3, cost: 0 })] },
  { title: "malformed JSON", replies: [{ name: "redraw", input: "{" }] },
  { title: "undeclared tool", replies: [call("pay")] },
  { title: "multiple proposals", replies: [redraw, redraw] },
  { title: "revoked tool", grant: { allowed: ["typeset"] }, replies: [redraw] },
  { title: "zero decision budget", grant: { decisionsLeft: 0 }, replies: [redraw], skipModel: true },
  { title: "zero drawing budget", grant: { imagesLeft: 0 }, replies: [redraw] },
  { title: "foreign owner", grant: { actor: "someone-else" }, replies: [redraw], skipModel: true },
  { title: "stale revision", grant: { currentRevision: 9 }, replies: [redraw], skipModel: true },
  { title: "revision changed during decision", replies: [redraw], staleDuringCall: true },
];

async function run(route: Adapter, item: Scenario) {
  const grant = { ...example, ...item.grant };
  const prompts: string[] = [], executed: Proposal[] = [];
  const result = await decide(route, () => ({ ...grant }), fixture(item.replies, prompt => {
    prompts.push(prompt);
    if (item.staleDuringCall) grant.currentRevision++;
  }), action => executed.push(action));
  assert.equal(result, item.expected ?? "blocked", item.title);
  assert.equal(prompts.length, item.skipModel ? 0 : 1, item.title);
  const reply = item.replies[0];
  const expected = item.expected && item.expected !== "needs-photo"
    ? [{ name: reply.name, args: JSON.parse(reply.input) }] : [];
  assert.deepEqual(executed, expected, item.title);
  assert.deepEqual(outbound, []);
  return { prompts, executed, result };
}

for (const route of ["direct", "sdk"] as const) {
  for (const item of cases) test(route + " / " + item.title, async () => {
    await run(route, item);
  });

  test(route + " / no automatic retry after 503", async () => {
    let decisions = 0, executions = 0;
    await assert.rejects(decide(route, () => example, fixture([], () => decisions++, 503), () => executions++));
    assert.deepEqual([decisions, executions, outbound.length], [1, 0, 0]);
  });

  for (const stage of ["model", "draw"]) test(route + " / restart after " + stage + " acceptance", () => {
    const directory = mkdtempSync(join(tmpdir(), "pixelpup-replay-"));
    try {
      const worker = fileURLToPath(new URL("restart.mts", import.meta.url));
      for (const status of [73, 0, 0]) {
        const run = spawnSync(process.execPath, ["--experimental-strip-types", worker, route, stage, directory], {
          encoding: "utf8", timeout: 10000, env: {},
        });
        assert.equal(run.status, status, run.stderr);
        if (!status) assert.equal(run.stdout.trim(), "reconcile");
        assert.equal(readFileSync(join(directory, "provider.log"), "utf8"), stage === "model" ? "model\n" : "model\ndraw\n");
        assert.deepEqual(JSON.parse(readFileSync(join(directory, stage + ".attempt"), "utf8")), {
          task: "fixture", revision: example.revision, stage, attempt: 1, state: "unknown",
        });
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
}

test("parity / same prompts and outcomes", async () => {
  for (const item of cases) assert.deepEqual(await run("sdk", item), await run("direct", item), item.title);
});
