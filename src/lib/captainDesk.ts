import { bodyRig, part } from "./captainPose";

export type DeskBeat = {
  pace: "fetch" | "short" | "nod" | "quick" | "quiet";
  mood: "ready" | "unsure" | "happy" | "gentle" | "plain";
  pending?: boolean;
};
const length = { fetch: 700, short: 410, nod: 230, quick: 105, quiet: 0 };
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const n = (x: number) => Math.round(x * 100) / 100;
const pos = (x: number, y: number) => "translate(" + n(x) + " " + n(y) + ")";
const rot = (a: number) => " rotate(" + n(a) + ")";
const rad = Math.PI / 180;

// A single small stage above the input. Nothing here schedules, blocks or
// measures the reply. Sending again replaces the current gesture immediately.
export function mountDesk(svg: SVGSVGElement, send: HTMLButtonElement) {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const rig = bodyRig(svg);
  const actor = part(svg, "actor"), dip = part(svg, "dip"), head = part(svg, "head");
  const ear = part(svg, "ear"), farEar = part(svg, "otherEar"), gaze = part(svg, "pupil");
  const lids = part(svg, "lids"), blink = part(svg, "closed"), jaw = part(svg, "jaw");
  const paw = part(svg, "deliver"), hold = part(svg, "hold", "opacity");
  const parcel = part(svg, "parcel"), ball = part(svg, "pitch");
  const streak = part(svg, "trail", "d"), accent = part(svg, "accent", "opacity");
  svg.querySelectorAll('[data-part="closed"]').forEach(g => g.removeAttribute("opacity"));
  const start = performance.now();
  let beat: DeskBeat | undefined, writing = false, gentle = false;
  let unit = .6, x = 60, y = 80, sx = 314, sy = 106;
  let frame = 0, timer = 0, sent = 0, duration = 0, returned = 0;
  let fetching = false;
  let last = start, wag = 0, attention = 0, tilt = 0, calm = 0;
  let nextBlink = start + 2160;

  function stop() {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = timer = 0;
  }
  function wake() {
    if (timer) { clearTimeout(timer); timer = 0; }
    if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function measure() {
    // offset metrics stay in local pixels during the dialog's opening zoom.
    y = svg.clientHeight + 1;
    unit = Math.min(.69, y / 127);
    x = 88 * unit + 5;
    sx = (send.offsetParent?.clientLeft ?? 0) + send.offsetLeft + send.offsetWidth / 2;
    sy = y + (send.offsetParent?.clientTop ?? 0) + send.offsetTop + send.offsetHeight / 2;
    actor(pos(x, y) + " scale(" + unit + ")");
    wake();
  }
  function draw(time: number) {
    frame = 0;
    const dt = Math.min(100, Math.max(0, time - last));
    last = time;
    const still = motion.matches;
    const elapsed = time - start;
    const pending = !!beat?.pending;
    // The reach settles on its own clock. Pause the dive just after the
    // catch, then resume it once the reply arrives, even for a long wait.
    // A reply during the throw leaves the original arc uninterrupted.
    const moving = !still && !gentle && !!duration;
    const flight = moving ? clamp((time - sent) / duration) : 1;
    let t = flight;
    if (moving && fetching) {
      if (pending) t = Math.min(flight, .4);
      else if (returned) t = Math.min(flight, .4 + Math.max(0, time - returned) / duration);
    }
    const toss = fetching && t < .34;
    const catchAt = fetching && t >= .34 && t < .55;
    const waiting = pending && flight >= (fetching ? .55 : 1) && !still && !gentle && beat?.pace !== "quiet";
    const phase = waiting ? "wait" : toss ? "throw" : catchAt && flight < .55 ? "catch" :
      t < 1 ? (fetching ? "bring" : "nod") : "rest";
    if (svg.dataset.phase !== phase) svg.dataset.phase = phase;
    send.toggleAttribute("data-thrown", toss || catchAt);
    const happy = !pending && !gentle && beat?.mood === "happy";
    const confused = !pending && beat?.mood === "unsure";
    const listen = writing && !gentle;
    const follow = still ? 1 : 1 - Math.exp(-dt / 96);
    calm = mix(calm, gentle ? 1 : 0, follow);
    attention = mix(attention, listen ? 1 : 0, follow);
    const curious = waiting ? .44 + .14 * Math.sin(elapsed * .0028) : 0;
    tilt = mix(tilt, writing ? 0 : confused ? 1 : curious, follow);

    // Anticipate, catch at the lips, dive behind the desk, surface and set
    // the retrieved print down under the right paw. Both feet keep their grip.
    const reach = fetching ? smooth(flight / .31) * (1 - smooth((flight - .37) / .16)) : 0;
    const duck = fetching ? smooth((t - .40) / .15) * (1 - smooth((t - .55) / .18)) : 0;
    const offer = fetching ? smooth((t - .54) / .17) * (1 - smooth((t - .8) / .2)) : 0;
    const nod = !fetching && t < 1 ? Math.sin(t * Math.PI) : 0;
    const joyAge = time - (returned || sent);
    const joy = moving && happy && joyAge > 0 && joyAge < 870 ? Math.sin(Math.PI * joyAge / 870) : 0;
    const energy = Math.max(reach, offer, joy, attention * .35, curious * .3);
    if (!still) wag += dt * (.003 + .013 * energy) * (1 - .82 * calm);
    const breathe = still ? 0 : Math.sin(elapsed * .0021);
    const hx = 2 + 16 * reach + 13 * offer - 5 * tilt + 2 * attention;
    const hy = -50 + 10 * calm + 1.45 * breathe - 13 * attention - 26 * reach - 33 * offer + 6 * nod - 8 * joy;
    const angle = -5 - 9 * reach + 19 * tilt - 6 * attention + 4 * offer + 5 * calm + joy * 7;
    const enter = still || duration ? 600 : elapsed;
    rig({ hx, hy, approach: energy, load: duck * .57, jump: 0, land: 1000, aim: 0,
      enter, energy, rest: calm, wag });
    head(pos(hx, hy) + rot(angle) + " scale(.166 .16) translate(-445 -501)");
    dip(pos(0, 117 * duck));
    ear("rotate(" + n(-9 + energy * 13 + tilt * 16 + nod * 13) + " 310 268)");
    farEar("rotate(" + n(8 - energy * 14 + tilt * 10 - nod * 8) + " 628 312)");
    jaw("translate(445 666) scale(1 " + n(toss ? .96 * smooth((t - .09) / .22) : 0) + ")");
    hold(catchAt ? "1" : "0");
    const closing = still ? 0 : Math.max(joy > .42 ? 1 : 0, clamp(1 - Math.abs(time - nextBlink) / 75), duck);
    if (time > nextBlink + 100) nextBlink = time + 2900 + Math.random() * 2700;
    lids("scale(1 " + n(1 - closing) + ")");
    blink("scale(1 " + (closing < .78 ? 0 : happy ? -1 : 1) + ")");
    accent(String(n(Math.max(joy, offer, confused ? tilt * (1 - calm) : 0))));
    const mx = hx - Math.sin(angle * rad) * 38;
    const my = hy + Math.cos(angle * rad) * 38;
    gaze(pos(11 - 10 * calm - 9 * tilt, toss ? -11 * Math.sin(t * 9) : 4 + 6 * attention - 5 * calm));

    if (toss) {
      const u = t / .34;
      const arc = (q: number) => [mix(sx, x + mx * unit, q),
        mix(sy, y + my * unit, q) - y * .84 * 4 * q * (1 - q)];
      const [bx, by] = arc(u);
      ball(pos(bx, by) + rot(-205 * u) + " scale(" + mix(1.12, 1.17 * unit, u) + ")");
      const trail = [];
      for (let j = 0; j <= 6; j++) trail.push(arc(clamp(u - .28 + j * .037)).map(n));
      streak("M" + trail.join("L"));
    } else {
      ball("scale(0)");
      streak("M0 0");
    }

    const put = fetching ? smooth((t - .76) / .24) : 1;
    const present = !pending && beat?.mood === "ready" && !gentle && (!fetching || t >= .55);
    const lift = 60 * (1 - smooth((enter - 240) / 255));
    const roll = fetching ? Math.sin(Math.PI * put) : 0;
    parcel(present ? pos(mix(mx, 83, put), mix(my + 13 + 117 * duck, -29, put) - roll * 7 + lift) +
      rot(mix(-13, 9, put)) + " scale(" + (.76 + .24 * put) + ")" : "scale(0)");
    paw(pos(6 * roll + (present ? 4 * put : 0), -12 * roll) + rot(-6 * roll));

    if (still) return;
    if (flight < 1 || (!pending && t < 1) || elapsed < 670 || joy > 0 || Math.abs(nextBlink - time) < 165 ||
      Math.abs(attention - Number(listen)) > .01 || Math.abs(calm - Number(gentle)) > .01) wake();
    else timer = window.setTimeout(wake, 70);
  }

  const observer = new ResizeObserver(measure);
  observer.observe(svg);
  motion.addEventListener("change", wake);
  const visibility = () => document.hidden ? stop() : wake();
  document.addEventListener("visibilitychange", visibility);
  measure();
  let mounted = false;
  return {
    update(next: DeskBeat | undefined, typing: boolean, quiet: boolean) {
      if (next !== beat) {
        if (beat?.pending && next && !next.pending && next.pace !== "quiet") {
          returned = performance.now();
        } else {
          returned = 0;
          sent = performance.now();
          fetching = next?.pace === "fetch" || next?.pace === "short";
          duration = next && mounted && !motion.matches ? length[next.pace] : 0;
        }
        beat = next;
      }
      mounted = true;
      writing = typing;
      gentle = quiet;
      if (gentle) duration = 0;
      wake();
    },
    destroy() {
      stop();
      observer.disconnect();
      motion.removeEventListener("change", wake);
      document.removeEventListener("visibilitychange", visibility);
    },
  };
}
