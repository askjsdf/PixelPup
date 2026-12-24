// Optional browser fixture. Generate in a disposable build only, e.g. set PP_LAB_FIXTURE
// to the absolute path of its public/ directory under /tmp, then start Next on 127.0.0.1:3035.
// Load /lab-benchmark.html in the foreground. No customer draft or API is used.
// This synthetic probe cannot certify physical touch latency or emulate a different DPR.
import test from "node:test";
import assert from "node:assert/strict";
import { realpathSync, writeFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { storageKey } from "../../src/lib/lab/project";

const script = String.raw`
const key = "${storageKey}", frame = document.querySelector("iframe"), log = document.querySelector("pre");
const output = message => log.textContent += message + "\n";
const check = (ok, info) => { if (!ok) throw Error(info); };
const page = () => frame.contentWindow;
const el = id => page().document.querySelector('[data-testid="lab-' + id + '"]');
const paint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const click = async name => { el(name).click(); await paint(); };
async function openPage() {
  await new Promise(resolve => { frame.onload = resolve; frame.src = "/lab/"; });
  for (let i = 0; i < 100; i++) {
    if (/This browser only|Restored on this device/.test(page().document.body.innerText)) return;
    await paint();
  }
  throw Error("Lab not ready");
}
function pointer(type, x, y, id=15) {
  el("handle").dispatchEvent(new (page().PointerEvent)(type, {
    bubbles:true, pointerId:id, pointerType:"touch", clientX:x, clientY:y,
    button:0, buttons:type === "pointerup" ? 0 : 1, isPrimary:id===15,
  }));
}
function attach() {
  const button = el("handle");
  // Synthetic pointers have no OS contact. Only stub pointer capture on this disposable element.
  button.setPointerCapture = () => {};
  const r = button.getBoundingClientRect();
  return [r.x+r.width/2, r.y+r.height/2];
}
const value = id => Number(el(id).value);
const keydown = async (key,ctrlKey=false) => {
  el("handle").dispatchEvent(new (page().KeyboardEvent)("keydown",{key,ctrlKey,bubbles:true}));
  await paint();
};
function compare() {
  const svg = el("preview").querySelector("svg");
  const img = svg.querySelector("image").getBoundingClientRect();
  const r = svg.getBoundingClientRect();
  const x = r.x + (123 + value("x") * .448) * r.width/246;
  const y = r.y + (51 + value("y") * .448) * r.height/156;
  return Math.hypot(img.x+img.width/2-x,img.y+img.height/2-y);
}
async function drag(width, round) {
  frame.width = String(width);
  await click("reset");
  await paint();
  const [x,y] = attach();
  let a=x,b=y, intervals=[], errors=[], last=0, start=0, positions=new Set();
  pointer("pointerdown",x,y);
  await paint();
  await new Promise((resolve,reject) => {
    function step(now) {
      try {
        if (!start) start=now;
        if (last) intervals.push(now-last);
        last=now;
        errors.push(compare());
        positions.add(value("x")+":"+value("y"));
        const t=now-start, unit=el("preview").querySelector("svg").getBoundingClientRect().width * .448/246;
        a=x+unit*11*Math.sin(t*.009+round);
        b=y+unit*11*Math.cos(t*.012+round);
        pointer("pointermove",a,b);
        if (t<10000) requestAnimationFrame(step); else resolve();
      } catch(e) { reject(e); }
    }
    requestAnimationFrame(step);
  });
  pointer("pointerup",a,b);
  await paint();
  intervals.sort((a,b)=>a-b);
  const p95 = intervals[Math.ceil(.95*intervals.length)-1], err=Math.max(...errors);
  check(positions.size > 30,"pointer did not move enough");
  check(page().innerWidth===width,"iframe width mismatch");
  check(page().document.body.scrollWidth <= width,"horizontal overflow");
  output([width,round,intervals.length,positions.size,p95.toFixed(2),err.toFixed(3),
    p95<=33 && err<=1 ? "OK":"RETEST"].join("  "));
}
async function main() {
  check(location.origin==="http://127.0.0.1:3035", "Use isolated 127.0.0.1:3035");
  check(!localStorage.getItem(key),"A draft exists. Use a fresh isolated browser.");
  output(navigator.userAgent+" / DPR "+devicePixelRatio);
  try {
    await openPage();
    await click("photo"); await click("art"); await click("bandana");
    const svg = () => el("preview").querySelector("svg").outerHTML;
    const first = svg();
    await click("clear"); await click("bandana"); await click("art");
    check(first===svg(),"entry mismatch");
    await keydown("ArrowRight"); check(value("x")===1,"right");
    await keydown("Home"); check(value("x")===0,"home");
    await keydown("z",true); check(value("x")===1,"undo");
    await click("enhance"); check(!el("handle") && value("x")===1,"fallback");
    await click("enhance"); await click("reset");
    const [x,y]=attach();
    pointer("pointerdown",x-10,y); pointer("pointerdown",x+10,y,16);
    pointer("pointermove",x+20,y,16); pointer("pointerup",x+20,y,16); pointer("pointerup",x-10,y);
    await paint(); check(value("zoom")===150,"pinch");
    el("chat").value="bigger"; el("chat").form.requestSubmit();
    await paint(); check(value("zoom")===170,"command");
    await click("photo"); await openPage(); await click("bandana");
    check(value("zoom")===170,"restore");
    output("PASS  both entries, keyboard reset/undo, fallback, pinch, command, restore");
    output("width  run  frames  poses  p95-ms  max-CSS-px");
    for(const width of [320,390,1366]) for(let i=1;i<=3;i++) await drag(width,i);
    check(!page().performance.getEntriesByType('resource').some(r=>r.name.includes('/api/')),"unexpected API request");
    output("DONE / no API requests");
  } finally {
    const last=JSON.parse(localStorage.getItem(key)||"null");
    if(last && !last.local && last.source==="art") localStorage.removeItem(key);
  }
}
main().catch(e=>output("STOP "+e.message));
`;

test("S1.9 · browser probe syntax and isolated setup", () => {
  assert.doesNotThrow(() => new Function(script));
  const dir = process.env.PP_LAB_FIXTURE;
  if (!dir) return;
  const path = realpathSync(dir);
  assert.ok(!relative(realpathSync("/tmp"), path).startsWith("..") && basename(path) === "public");
  assert.notEqual(path, realpathSync("public"));
  const html = `<!doctype html><meta charset="utf-8"><title>PixelPup Lab · synthetic test</title>
<style>body{font:14px monospace;background:#faf7ee;color:#272d37;margin:16px}pre{white-space:pre-wrap}iframe{border:0;transform-origin:0 0;transform:scale(.5)}</style>
<b>Local synthetic touch • 9 × 10 seconds • keep this tab visible</b>
<pre></pre><iframe width="390" height="1350"></iframe><script>${script}</script>`;
  writeFileSync(join(path, "lab-benchmark.html"), html, { flag: "wx" });
});
