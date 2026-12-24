import { bodyRig, part } from "./captainPose";

// All distances are in the edge sketch's viewBox. (0,0) is the point between the paws.
type Phase = "watch" | "near" | "wind" | "pounce" | "caught" | "miss" | "release" | "sleep" | "dizzy" | "pet";
const clamp = (n: number, min = 0, max = 1) => Math.max(min, Math.min(n, max));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);
const rad = Math.PI / 180;
const n = (x: number) => Math.round(x * 100) / 100;
const at = (x: number, y: number) => "translate(" + n(x) + " " + n(y) + ")";
const turn = (a: number) => " rotate(" + n(a) + ")";
const scale = (w: number, h = w) => " scale(" + Math.round(w * 10000) / 10000 + " " + Math.round(h * 10000) / 10000 + ")";

const flight = 234, face = .166;

export function attachFetch(button: HTMLButtonElement) {
  const page = button.closest<HTMLElement>(".pup")!;
  const svg = button.querySelector("svg")!;
  const rig = bodyRig(svg), head = part(svg, "head");
  const hold = part(svg, "hold", "opacity"), toss = part(svg, "toss"), tossVisible = part(svg, "toss", "opacity");
  const snout = part(svg, "snout"), jaw = part(svg, "jaw");
  const pupils = part(svg, "pupil"), lids = part(svg, "lids"), closed = part(svg, "closed");
  const marks = part(svg, "marks");
  const ear = part(svg, "ear"), otherEar = part(svg, "otherEar");
  svg.querySelectorAll('[data-part="closed"]').forEach(g => g.removeAttribute("opacity"));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const mouse = matchMedia("(any-hover:hover) and (any-pointer:fine) and (forced-colors:none)");
  const cover = page.querySelector(".pp-hero");
  const collection = page.querySelector<HTMLElement>(".pp-boxes");
  let onCover = !!cover, atBoxes = false;
  const appeared = performance.now();
  let phase: Phase = "watch", started = appeared, lastActivity = appeared;
  let frame = 0, timer = 0, lastFrame = 0;
  let edge = 0, middle = 0, unit = 1, limitRight = 50;
  let visibleBall = false, blocked = false, armed = true;
  let x = -500, y = -220, aimX = 0, aimY = 0, aimAngle = 0;
  let hx = 0, hy = -44, angle = 0, inertia = 0, gazeX = -12, gazeY = -4;
  let wag = 0, energy = 0, rest = 0, landedAt = -1000;
  let crouchX = 0, crouchY = 0, crouchTilt = 0;
  let turns = 0, direction = 0, turnedAt = 0, extreme = 0, lastDizzy = -5000;
  let misses = 0, lastMiss = -20000;
  let nextBlink = started + 2100, blinkAt = -1000, hoveredAt = 0;
  const distance = () => Math.hypot(x, (y + 69) * .95);
  const quiet = () => atBoxes && collection?.dataset.tier === "memorial";

  function enter(next: Phase, time: number) {
    if (phase === next && button.dataset.fetch === next) return;
    phase = next;
    started = time;
    button.dataset.fetch = next;
  }
  function wake() {
    if (timer) { clearTimeout(timer); timer = 0; }
    if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function pause() {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = timer = 0;
  }
  function reset() {
    if (reduced.matches) { landedAt = -1000; wag = 0; }
    visibleBall = false;
    hoveredAt = 0;
    armed = true;
    turns = 0;
    lastActivity = performance.now();
    enter("watch", lastActivity);
    wake();
  }
  function size() {
    const rect = svg.getBoundingClientRect();
    unit = rect.width / 440 || 1;
    edge = rect.left + rect.width / 2;
    middle = rect.bottom - 16 * unit;
    limitRight = clamp((window.innerWidth - edge) / unit - 74, 32, 77);
    reset();
  }

  function move(e: PointerEvent) {
    if (e.pointerType !== "mouse" || !mouse.matches || reduced.matches || e.buttons) {
      if (visibleBall) reset();
      return;
    }
    const time = performance.now();
    const target = e.target as Element;
    if (target.closest("input,textarea,select,[contenteditable=true]")) return reset();
    blocked = !button.contains(target) && !!target.closest("button,a,summary,[role=button]");
    x = (e.clientX - edge) / unit;
    y = (e.clientY - middle) / unit;
    visibleBall = true;
    lastActivity = time;
    const d = distance();
    if (d > 182) armed = true;
    if (phase === "caught" && (Math.hypot(x - aimX, y - aimY) > 9 || blocked)) {
      enter("release", time);
    }
    if ((d < 143 || button.contains(target)) && !blocked) {
      if (!hoveredAt) hoveredAt = time;
    } else hoveredAt = 0;

    // Count actual changes of direction over a reasonable distance, not pointer jitter.
    if (time - turnedAt > 390) { turns = 0; direction = 0; extreme = x; turnedAt = time; }
    if (direction * (x - extreme) > 0) extreme = x;
    if (Math.abs(x - extreme) > 78 && x > -580 && Math.abs(y) < 360) {
      if (direction) turns++;
      direction = Math.sign(x - extreme);
      extreme = x;
      turnedAt = time;
    }
    wake();
  }

  function draw(time: number) {
    frame = 0;
    const seconds = clamp(time - lastFrame, 0, 96) / 1000;
    const dt = clamp(time - lastFrame, 1, 48);
    lastFrame = time;
    const still = reduced.matches;
    const elapsed = time - appeared;
    const idle = time - lastActivity;
    const gentle = quiet();
    const play = visibleBall && !still && !gentle && mouse.matches;
    const d = visibleBall ? distance() : 800;
    const age = time - started;
    const hover = hoveredAt ? time - hoveredAt : 0;
    const near = play && !blocked ? ease(clamp((415 - d) / 300)) : 0;
    const reachable = play && !blocked && d < 124 && x > -107 && x < limitRight && y > -156 && y < -18;
    const overEar = play && !armed && !blocked && Math.abs(x) < 54 && y < -76 && y > -126;

    if ((gentle || still || blocked) && phase !== "watch") enter("watch", time);
    if (phase === "watch" || phase === "near" || phase === "sleep") {
      if (overEar && hover > 420 && idle < 18000) {
        enter("pet", time);
      } else if (play && turns >= 5 && time - lastDizzy > 4200) {
        enter("dizzy", time);
        lastDizzy = time;
        turns = 0;
      } else if (armed && reachable && hover > 140 && elapsed > 520 && time - landedAt > 430) {
        // Commit to this spot. If the ball moves during the wind-up he can actually miss.
        aimX = x;
        aimY = y;
        aimAngle = clamp(-x * .23, -22, 22);
        armed = false;
        enter("wind", time);
      } else if (idle > 21000 && !still && !gentle) enter("sleep", time);
      else enter(near > .56 && !blocked ? "near" : "watch", time);
    } else if (phase === "pet" && (!overEar || idle >= 18000)) enter("watch", time);
    else if (phase === "wind" && age >= 230) {
      crouchX = hx; crouchY = hy; crouchTilt = angle;
      enter("pounce", time);
    } else if (phase === "pounce" && age >= flight) {
      landedAt = time;
      const caught = Math.hypot(x - aimX, y - aimY) <= 18;
      enter(caught ? "caught" : "miss", time);
      if (caught) misses = 0;
      else {
        misses = time - lastMiss < 14000 ? misses + 1 : 1;
        lastMiss = time;
        nextBlink = time + 185;
      }
    } else if (phase === "caught" && age > 2080) enter("release", time);
    else if ((phase === "miss" && age > (misses % 3 === 0 ? 1700 : 815)) || (phase === "release" && age > 320) ||
             (phase === "dizzy" && age > 1170)) enter("watch", time);

    const t = time - started;
    const tired = phase === "sleep", caught = phase === "caught";
    const lunging = phase === "pounce", winding = phase === "wind";
    const wind = winding ? ease(clamp(t / 176)) : 0;
    const land = lunging ? 0 : time - landedAt;
    const jump = lunging ? clamp(t / flight) : land < 410 ? 1 : 0;
    const breath = still ? 0 : Math.sin(elapsed * .00225);
    const sniff = still || tired || d < 280 || gentle ? 0 : Math.pow(Math.max(0, Math.sin(elapsed * .00079 - 1.9)), 9);
    const bearing = visibleBall ? clamp(x / (Math.abs(y + 50) + 75), -1, 1) : -.42;
    const attention = near * (armed ? 1 : .56);
    let targetX = bearing * (3 + 10 * attention) - sniff * 3;
    let targetY = -44 + breath * .95 - attention * (18 + clamp(-y / 144) * 8) - sniff * 6;
    let roll = -bearing * (3 + 8 * attention) - 1.2 * breath + 4 * sniff;
    let opening = 0, load = 0;

    // Target the centre of the ball in his jaws, not the centre of the face.
    const reach = 237 * face;
    const biteX = aimX + Math.sin(aimAngle * rad) * reach;
    const biteY = aimY - Math.cos(aimAngle * rad) * reach;
    if (winding) {
      targetX = mix(targetX, -aimX * .07, wind);
      targetY = mix(targetY, -34, wind);
      roll = mix(roll, -aimAngle * .3, wind);
      load = wind;
      opening = .34 * wind;
    } else if (lunging) {
      const leap = jump * (1 + .72 * (1 - jump));
      const arch = Math.sin(leap * Math.PI);
      hx = mix(crouchX, biteX, leap);
      hy = mix(crouchY, biteY, leap) - (19 + clamp((aimY + 128) / 104) * 21) * arch;
      angle = mix(crouchTilt, aimAngle, leap) - 6 * arch;
      opening = .34 + .81 * Math.sin(jump * Math.PI);
      load = 1 - ease(clamp(jump * 3));
    } else if (caught) {
      const shake = Math.sin(t * .021) * Math.exp(-t / 560);
      targetX = -5 + 4 * shake;
      targetY = -81 + 1.6 * breath;
      roll = 6 + 16 * shake;
    } else if (phase === "miss") {
      targetX = aimX * .11;
      targetY = -58;
      roll = -13;
      opening = .54 * (1 - ease(clamp(t / 290)));
      // On the third miss he ducks behind the sill, then peeks up again.
      if (misses % 3 === 0 && t > 440) {
        const sulk = ease(clamp((t - 440) / 350)) * ease(clamp((1700 - t) / 380));
        targetY += 62 * sulk;
        roll += 17 * sulk;
      }
    } else if (phase === "pet") {
      targetX = -7;
      targetY = -51 + breath * 2;
      roll = 10 + 7 * Math.sin(t * .008);
    } else if (phase === "dizzy") {
      roll += 13 * Math.sin(t * .014);
      targetY += 7 * Math.cos(t * .014);
      targetX = 6 * Math.sin(t * .014);
    } else if (tired) {
      roll = 5 + breath;
      targetX = -4;
      targetY = -39 + breath;
    }

    // Touchdown persists if the user immediately snatches the ball back.
    // The feet arrive at 191/228 ms. The chin dips after them, then recovers.
    const settling = !lunging && land < 410;
    if (settling) {
      const fall = ease(clamp(land / 302));
      const dip = Math.sin(Math.PI * clamp((land - 186) / 224));
      // Scoop a low ball over the returning paw before planting it.
      const scoop = clamp((aimY + 72) / 48);
      hx = mix(biteX, targetX, ease(clamp(land / (302 - 108 * scoop))));
      hy = mix(biteY, targetY, fall) + 12 * dip - 22 * scoop * Math.sin(Math.PI * clamp(land / 238));
      angle = mix(aimAngle, roll, fall);
    } else if (!lunging) {
      const follow = still ? 1 : 1 - Math.exp(-dt / (winding ? 42 : 109));
      inertia = mix(inertia, angle - roll, 1 - Math.exp(-dt / 78));
      hx = mix(hx, targetX, follow);
      hy = mix(hy, targetY, follow);
      angle = mix(angle, roll, follow);
    }
    const excited = caught || winding || lunging || phase === "pet";
    const intensity = tired || gentle ? 0 : excited ? 1 : attention * .88;
    energy = still ? 0 : mix(energy, intensity, 1 - Math.exp(-dt / 156));
    rest = still ? 0 : mix(rest, tired ? 1 : 0, 1 - Math.exp(-seconds / (tired ? .42 : .11)));
    // Integrate speed instead of multiplying absolute time, so the wag never
    // jumps mid-swing when the ball moves. The tip trails the root.
    if (!still) wag += seconds * ((tired ? .9 : 3.25 + 1.1 * Math.cos(elapsed * .002)) + energy * 16);
    const approach = clamp((-hy - 44) / 25);
    rig({ hx, hy, approach, load, jump, land, aim: aimX, enter: still ? 600 : elapsed, energy, rest, wag });
    const tall = Math.max(approach, jump * (1 - ease(clamp(land / 300))), caught ? 1 : 0);
    head(at(hx, hy) + turn(angle) + scale(face, mix(.148, face, tall) - .012 * load) + at(-445, -501));
    const twitch = still || tired ? 0 : Math.sin(elapsed * .035) * Math.pow(Math.max(0, Math.cos(elapsed * .0017)), 26);
    const flap = -12 + 20 * approach - load * 11 + clamp(inertia, -9, 9)
      - 22 * Math.sin(Math.PI * jump) + 13 * Math.sin(Math.PI * clamp(land / 271));
    ear("rotate(" + n(flap + 9 * twitch) + " 310 268)");
    otherEar("rotate(" + n(-flap * .72 - 12 * twitch) + " 628 312)");

    const cos = Math.cos(angle * rad), sin = Math.sin(angle * rad);
    // Hand the same ball back to the pointer in a little arc, no second jump.
    const drop = caught ? clamp((t - 1810) / 270) : 0;
    hold(drop > 0 ? "0" : "1");
    tossVisible(drop > 0 ? "1" : "0");
    if (drop > 0) {
      const bx = mix(hx - sin * reach, x, drop), by = mix(hy + cos * reach, y, drop);
      toss(at(bx, by - 37 * Math.sin(Math.PI * drop)) + turn(angle + drop * 160) + scale(mix(7.05 * face, 1 / unit, drop)));
    }
    const dx = visibleBall ? x - hx : -185, dy = visibleBall ? y - hy : -43;
    const focus = 15 / Math.max(52, Math.hypot(dx, dy));
    const eyeSpeed = still ? 1 : 1 - Math.exp(-dt / 38);
    gazeX = mix(gazeX, focus * (cos * dx + sin * dy), eyeSpeed);
    gazeY = mix(gazeY, focus * (cos * dy - sin * dx), eyeSpeed);
    pupils(at(gazeX, gazeY));
    snout(caught || lunging ? "" : at(gazeX * .34, gazeY * .29));
    jaw(at(445, 666) + scale(1, n(opening)));
    if (time > nextBlink) {
      blinkAt = time;
      nextBlink = time + 2600 + Math.random() * 3100;
    }
    const happy = phase === "pet" || (caught && t > 140 && t < 1500);
    const blink = tired || happy ? 1 : still || lunging ? 0 : clamp(1.6 - Math.abs(time - blinkAt - 85) / 49);
    lids(scale(1 + wind * .1, n((1 + wind * .12) * (1 - blink))));
    closed(scale(1, blink < .8 ? 0 : happy ? -1 : 1));
    marks(at(hx - 65, hy - 36));
    // Wait for the ear to clear the writing area after a high leap.
    const resting = phase === "near" || phase === "watch";
    const invite = resting && !blocked && !gentle &&
      (hover > 360 || (onCover && !still && elapsed > 1700 && elapsed < 4400 && (d > 240 || !visibleBall)));
    const cue = caught && t > 420 && t < 1570 ? "won" : invite ? "ask" : "";
    if (cue !== (button.dataset.note || "")) {
      if (cue) button.dataset.note = cue;
      else delete button.dataset.note;
    }
    if (still) return;
    // When untouched, keep a quiet breathing rhythm instead of running the display at full rate.
    const active = elapsed < 710 || time - blinkAt < 200 || nextBlink - time < 100 || idle < 430 ||
      (phase !== "watch" && phase !== "sleep" && phase !== "near") || energy > .18 || Math.abs(hx - targetX) > 1 || Math.abs(hy - targetY) > 1;
    if (active) wake();
    else timer = window.setTimeout(wake, 53);
  }

  const abort = new AbortController();
  const options = { passive: true, signal: abort.signal };
  const watch = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (e.target === cover) onCover = e.isIntersecting;
      if (e.target === collection) atBoxes = e.isIntersecting;
    }
    wake();
  });
  if (cover) watch.observe(cover);
  if (collection) watch.observe(collection);
  page.addEventListener("pointermove", move, options);
  for (const name of ["pointerleave", "pointercancel", "dragstart"]) page.addEventListener(name, reset, options);
  window.addEventListener("resize", size, options);
  window.addEventListener("blur", reset, options);
  window.addEventListener("scroll", reset, options);
  reduced.addEventListener("change", size, options);
  mouse.addEventListener("change", size, options);
  document.addEventListener("visibilitychange", () => { pause(); reset(); }, options);
  size();
  return () => {
    abort.abort();
    watch.disconnect();
    pause();
    delete button.dataset.fetch;
    delete button.dataset.note;
  };
}
