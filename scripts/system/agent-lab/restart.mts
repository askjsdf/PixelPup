import "#offline";
import { appendFileSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { decide, example, type Proposal } from "#decision";
import { fixture, redraw } from "#fixture";

// This executable is spawned with a fresh private directory per test.
// The fixture's receipt file stands in for the remote service. A recovering
// worker only knows the application attempt, never the fixture's receipt.
const [, , route, stopAt, directory] = process.argv;
if ((route !== "direct" && route !== "sdk") || (stopAt !== "model" && stopAt !== "draw")
  || !directory || !/[/]pixelpup-replay-[a-zA-Z0-9]{6}$/.test(directory)) throw Error("Use npm test");

function claim(stage: string) {
  try {
    writeFileSync(directory + "/" + stage + ".attempt", JSON.stringify({
      task: "fixture", revision: example.revision, stage, attempt: 1, state: "unknown",
    }), { flag: "wx", flush: true, mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    console.log("reconcile");
    process.exit(0);
  }
}
function accept(stage: string) {
  appendFileSync(directory + "/provider.log", stage + "\n", { flush: true });
  if (stopAt === stage) process.exit(73);
}

function draw(proposal: Proposal) {
  if (proposal.name !== "redraw") throw Error("Unexpected action");
  claim("draw");
  accept("draw");
}
const result = directory + "/model.result";
if (existsSync(result)) {
  draw(JSON.parse(readFileSync(result, "utf8")));
} else {
  claim("model");
  await decide(route, () => example, fixture([redraw], () => accept("model")), proposal => {
    writeFileSync(result, JSON.stringify(proposal), { flag: "wx", flush: true, mode: 0o600 });
    draw(proposal);
  });
}
throw Error("Expected interruption");
