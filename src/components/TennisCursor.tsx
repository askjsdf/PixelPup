"use client";

import { useEffect, useRef } from "react";

type Mark = { x: number; y: number; time: number; distance: number };
const life = 265;
const reach = 172;

// A quadratic spline keeps the pen smooth even when the mouse reports few points.
function curve(points: number[][]) {
  if (points.length < 2) return "";
  let d = "M" + points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i], next = points[i + 1];
    d += "Q" + points[i] + " " + [(x + next[0]) / 2, (y + next[1]) / 2];
  }
  return d + "L" + points[points.length - 1];
}

// Vary pressure and ink drift by distance travelled, so the line never jitters at rest.
function strokes(marks: Mark[], now: number) {
  const left: number[][] = [], right: number[][] = [], dry: number[][] = [];
  const end = marks[marks.length - 1].distance;
  for (let i = 0; i < marks.length; i++) {
    const {x, y, distance, time} = marks[i];
    const a = marks[i - 1] ?? marks[i], b = marks[i + 1] ?? marks[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = (a.y - b.y) / length, ny = (b.x - a.x) / length;
    const offset = (n: number) => [x + nx * n, y + ny * n];
    const weight = Math.min(1 - (now - time) / life, 1 - (end - distance) / reach, i / 5);
    const wobble = Math.sin(distance * .095) + .48 * Math.sin(distance * .31);
    const radius = weight * (1.8 + .34 * Math.sin(distance * .14));
    left.push(offset(wobble + radius));
    right.push(offset(wobble - radius));
    dry.push(offset(3 + weight * 2.7 + Math.sin(distance * .082)));
  }
  return [curve(left) + curve(right.reverse()).replace("M", "L") + "Z", curve(dry)];
}

// Shared by the cursor and Captain’s mouth. The origin is the ball’s hit point.
export function TennisBallInk() {
  return <g fill="none" stroke="none" strokeLinecap="round" strokeLinejoin="round">
    {/* The turquoise ball from Captain’s second pose, with two curved felt seams. */}
    <path d="M-1-13.2C7-14 13.6-7.7 13.2.5S6.3 13.9-1.2 13-14.3 6.1-13-.9-8.6-12.6-1-13.2Z"
      fill="#24dfc9" stroke="#fffdf3" strokeWidth="4.2"/>
    <path d="M-10-6l7-5 M-11-2L1-11 M-9 0L4-10 M-6 1L7-9 M-5 4L7-5 M-3 6L10-4 M0 8L11 0 M2 10l8-6"
      stroke="#b0fbdb" strokeWidth="1.1"/>
    <path d="M-10 7Q3 14 11 .2Q9 10 1 12Q-5 13-10 7" fill="#15b4a8"/>
    <path d="M-13-1C-5-2 1 5-1 13M2-13C1-5 6 1 13 1"
      stroke="#233138" strokeWidth="4.4"/>
    <path d="M-13-1C-5-2 1 5-1 13M2-13C1-5 6 1 13 1"
      stroke="#fffdf3" strokeWidth="2.45"/>
    <path d="M-2.8-12.9C5-15 13.7-8.2 13.1.6 12.8 8 6.8 13.9-1.3 13-9.6 12.2-14.1 5.7-13-.9-11.6-10.4-5-13 0-13.3"
      stroke="#20262e" strokeWidth="2"/>
    <path d="M-11 4Q-9 10-3 11.4M7-9.6l2.3 2.2" stroke="#233138" strokeWidth=".95"/>
  </g>;
}

export function TennisCursor() {
  const cursor = useRef<SVGSVGElement>(null);
  const head = useRef<SVGGElement>(null);
  const ball = useRef<SVGGElement>(null);
  const ink = useRef<SVGPathElement>(null);
  const pencil = useRef<SVGPathElement>(null);

  useEffect(() => {
    const svg = cursor.current!;
    // Only the public storefront has this wrapper. The studio never mounts a cursor.
    const page = svg.closest<HTMLElement>(".pup");
    if (!page) return;
    const mouse = matchMedia("(any-hover: hover) and (any-pointer: fine) and (forced-colors: none)");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const marks: Mark[] = [];
    let last: Mark | undefined;
    let frame = 0, angle = -14;

    function clearTrail() {
      cancelAnimationFrame(frame);
      frame = 0;
      marks.length = 0;
      ink.current?.removeAttribute("d");
      pencil.current?.removeAttribute("d");
    }
    function hide() {
      page!.removeAttribute("data-tennis");
      last = undefined;
      clearTrail();
    }
    function paint() {
      const now = performance.now();
      while (marks.length && now - marks[0].time >= life) marks.shift();
      if (marks.length < 2 || page!.querySelector('button[data-fetch="caught"]')) return clearTrail();
      const fade = 1 - (now - marks[marks.length - 1].time) / life;
      const [line, accent] = strokes(marks, now);
      ink.current!.setAttribute("d", line);
      pencil.current!.setAttribute("d", accent);
      ink.current!.style.opacity = String(fade);
      pencil.current!.style.opacity = String(fade * .8);
      frame = requestAnimationFrame(paint);
    }
    function move(e: PointerEvent) {
      if (e.pointerType !== "mouse" || !mouse.matches) return hide();
      const target = e.target as Element;
      if (target.closest("input,select,textarea,[contenteditable=true],:disabled")) return hide();
      const x = e.clientX, y = e.clientY, time = performance.now();
      const dx = x - (last?.x ?? x), dy = y - (last?.y ?? y);
      const step = Math.hypot(dx, dy);
      const distance = (last?.distance ?? 0) + step;
      const state = e.buttons & 1 ? "down" : target.closest("a,button,summary,[role=button]") ? "over" : "idle";
      if (page!.dataset.tennis !== state) page!.dataset.tennis = state;
      // The centre always coincides with the actual hit point. Only the seams roll.
      head.current!.setAttribute("transform", "translate(" + x + " " + y + ")");
      if (last && step && !reduced.matches) {
        angle = (angle + dx * 1.6 + dy * .85) % 360;
        ball.current!.setAttribute("transform", "rotate(" + angle + ")");
        while (marks.length && distance - marks[0].distance > reach) marks.shift();
        // Fill long gaps on fast flicks without drawing across the whole screen.
        const start = Math.min(reach, step);
        const count = Math.ceil(start / 5);
        for (let i = marks.length ? count - 1 : count; i >= 0; i--) {
          const back = start * i / count;
          marks.push({x: x - dx * back / step, y: y - dy * back / step, time, distance: distance - back});
        }
        if (!frame) frame = requestAnimationFrame(paint);
      }
      last = {x, y, time, distance};
    }

    const controller = new AbortController();
    const options = { passive: true, signal: controller.signal };
    for (const type of ["pointermove", "pointerover", "pointerdown", "pointerup"] as const) {
      page.addEventListener(type, move, options);
    }
    for (const type of ["pointerleave", "pointercancel", "dragstart"] as const) {
      page.addEventListener(type, hide, options);
    }
    window.addEventListener("blur", hide, options);
    document.addEventListener("visibilitychange", hide, options);
    mouse.addEventListener("change", hide, options);
    reduced.addEventListener("change", clearTrail, options);
    return () => { controller.abort(); hide(); };
  }, []);

  return <svg className="tennis-cursor" ref={cursor} aria-hidden="true" focusable="false"
    width="1" height="1" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path ref={ink} fill="#252b32" stroke="#fffdf3" strokeWidth="1.3" paintOrder="stroke"/>
    <path ref={pencil} stroke="#119ca4" strokeWidth="1.65" strokeDasharray="4 7 15 4 27 8 43 6"/>
    <g ref={head}>
      <path className="tennis-rays" d="M-11-15l-3-5 M-4-17l-.5-6 M3-17l2-4" stroke="#db4b3d" strokeWidth="2.3"/>
      <g className="tennis-press">
        <g ref={ball} transform="rotate(-14)">
          <TennisBallInk/>
        </g>
      </g>
    </g>
  </svg>;
}
