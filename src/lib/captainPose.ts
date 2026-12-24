// Body coordinates are in the same window as the ball. The sill runs through
// (0,0). Paws are constrained to it except between push-off and touchdown.
const clamp = (x: number) => Math.max(0, Math.min(x, 1));
const smooth = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const n = (x: number) => Math.round(x * 100) / 100;
const point = (x: number, y: number) => n(x) + " " + n(y);
const at = (x: number, y: number) => "translate(" + point(x, y) + ")";
const rotate = (a: number) => " rotate(" + n(a) + ")";

// Corresponding cubic controls run clockwise from the outside of the paw.
// Rolling shifts the knuckles up and rounds off the heel without losing volume.
const curled = [-18,-9,-14,-11,-10,-12, -7,-15,-4,-14,-2,-15, 2,-17,9,-14,11,-11,
  16,-10,20,-5,19,2, 19,8,15,12,11,10, 9,15,2,15,-1,12, -6,16,-15,15,-16,9, -20,7,-19,2,-19,-1];
const spread = [-22,-5,-19,-10,-15,-10, -15,-18,-8,-22,-3,-17, 2,-24,11,-20,11,-14,
  20,-14,23,-5,18,1, 18,10,14,12,9,14, 5,15,1,16,-2,16, -7,16,-13,15,-16,9, -20,6,-19,2,-19,-1];
export function pawOutline(roll: number) {
  return "M-19 -1C" + curled.map((v, i) => n(v + roll * (spread[i] - v))).join(" ") + "Z";
}

export function part(svg: SVGSVGElement, name: string, attribute = "transform") {
  const nodes = [...svg.querySelectorAll<SVGElement>('[data-part="' + name + '"]')];
  let last = "";
  return (value: string) => {
    if (last === value) return;
    for (const g of nodes) g.setAttribute(attribute, value);
    last = value;
  };
}

function foreleg(svg: SVGSVGElement, side: -1 | 1) {
  const id = side < 0 ? "left" : "right";
  const leg = part(svg, id + "Leg", "d"), paw = part(svg, id + "Paw");
  const toes = part(svg, id + "Toes"), pads = part(svg, id + "Pads"), foot = part(svg, id + "Foot", "d");
  let lastRoll = -1;
  return (cx: number, cy: number, px: number, py: number, angle: number, stretch: number, reach: number) => {
    // The elbow bows out. The wrist always ends *inside* the paw, including
    // when the paws touch down before the shoulders finish travelling.
    const sx = cx + side * 32, sy = cy + 4;
    const elbow = (sx + px) / 2 + side * 6;
    const mid = (sy + py) / 2;
    const bend = smooth((side * (px - sx) - 7) / 24);
    const p = (x: number, y: number, offset: number) => point(x + side * offset, y);
    leg("M" + p(sx, sy - 10 * bend, 12) + "Q" + p(elbow, mid - 12 * bend, 12) + " " + p(px, py - 7 * bend, 9) +
        "L" + p(px, py + 8 * bend, -9) + "Q" + p(elbow, mid + 26 * bend, -12) + " " + p(sx, sy + 5, -11));
    paw(at(px, py) + rotate(angle) + " scale(" + point(1 + stretch * .11, 1 - stretch * .17) + ")");
    const flip = smooth((reach - .42) / .37);
    if (flip !== lastRoll) {
      foot(pawOutline(flip));
      toes(at(0, 12 * flip) + " scale(1 " + n(1 - flip) + ")");
      pads(at(0, 9 * (1 - flip)) + " scale(1 " + n(flip) + ")");
      lastRoll = flip;
    }
  };
}

type Pose = {
  hx: number; hy: number; approach: number; load: number; jump: number; land: number;
  aim: number; enter: number; energy: number; rest: number; wag: number;
};

export function bodyRig(svg: SVGSVGElement) {
  const chest = part(svg, "chest"), rise = part(svg, "rise"), sill = part(svg, "sill");
  const tail = part(svg, "tail"), tip = part(svg, "tip");
  const shadow = part(svg, "shadow", "opacity"), impact = part(svg, "impact", "opacity");
  const left = foreleg(svg, -1), right = foreleg(svg, 1);
  return ({ hx, hy, approach, load, jump, land, aim, enter, energy, rest, wag }: Pose) => {
    const peep = smooth((enter - 95) / 415);
    const airborne = jump * (1 - smooth(land / 325));
    const cx = hx * (.56 + .26 * airborne);
    const cy = hy + 28 + 6 * airborne;
    // The rump stays behind the ledge as the shoulders reach for the ball.
    rise(at(0, 101 * (1 - peep)));
    chest(at(cx, cy) + " skewX(" + n(-cx * .3) + ")");
    sill(at(Math.min(0, cx + 38) * .5, 0) + " scale(" + n(1 + Math.max(0, -cx - 38) / 161) + " 1)");
    const root = 24 * rest + 6 + Math.sin(wag) * (6 - 4 * rest + 18 * energy) - 9 * approach;
    const tailY = -7 - 5 * approach - 18 * airborne;
    const tailX = cx + 29 + (tailY - cy) * Math.tan(-cx * Math.PI / 600);
    tail(at(tailX, tailY) + rotate(root - Math.max(0, tailX - 33) * .82));
    tip("rotate(" + n((6 + 14 * energy) * Math.sin(wag - .93)) + " 35 -24)");

    // Both feet grip in unison. A small stagger during flight gives the leading
    // paw time to reach, curl and brace while the other is still trailing.
    let contact = 0, stroke = 0;
    for (const side of [-1, 1] as const) {
      const leading = side === (aim > 0 ? 1 : -1);
      const landing = land - (leading ? 191 : 228);
      const lift = smooth((jump - (leading ? .07 : .21)) / .74) * (1 - smooth(1 + landing / 193));
      const press = Math.sin(Math.PI * clamp(landing / 133));
      const plant = smooth((enter - (side === -1 ? 0 : 46)) / 184);
      const flex = Math.sin(plant * Math.PI) + press;
      const x = side * (46 + 4 * load + 1.3 * flex - 3 * approach) + (hx + .12 * aim + side * 10) * lift;
      const y = -5 + 41 * (1 - plant) - 9 * Math.sin(plant * Math.PI) + 2.4 * (press + load)
        - lift * Math.max(leading ? 18 : 11, -cy - (leading ? 10 : 22));
      const twist = side * (5 + 10 * load + 6 * flex + 23 * lift) - 10 * lift * Math.sign(aim || -1);
      (side === -1 ? left : right)(cx, cy, x, y, twist, load + flex, lift);
      contact += plant * (1 - lift);
      stroke = Math.max(stroke, press);
    }
    shadow(String(n(.18 * contact)));
    impact(String(n(stroke)));
  };
}
