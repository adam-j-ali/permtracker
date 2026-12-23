/**
 * The drawing kit for the site's small pictures: solid objects seen from above one corner (x runs down to the right, y
 * down to the left, z up), a dark ink edge, and three flat tones a face. Every function returns SVG text.
 */
export const INK = "#111111";
export const WHITE = "#ffffff";
export const LIME = "#2ECC40";
export const YELLOW = "#FFD24A";
export const BLUE = "#0066FF";
export const AMBER = "#F59E0B";
export const GREEN = "#059669";
export const TEAL = "#0E7490";
export const STONE = "#D7DCD3";

const LINE = 1.6;
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** `share` of the way from one colour to another. */
export const mix = (a, b, share) =>
  "#" + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * share).toString(16).padStart(2, "0")).join("");

const COS = Math.cos(Math.PI / 6);
export const num = (v) => (+v.toFixed(2)).toString();
/** A point in space to a point on the page. */
export const at = ([x, y, z = 0]) => [(x - y) * COS, (x + y) * 0.5 - z];

/** Every point drawn since the last `startFrame`, on the page: the picture is cropped to them (its shadow left out). */
let drawn = [];
export const startFrame = () => {
  drawn = [];
};
export const drawnPoints = () => drawn;
const keep = (point) => {
  drawn.push(point);
  return point.map(num).join(" ");
};
const pair = (p) => keep(at(p));
/** Makes the picture's frame reach a point a hand-drawn part comes to. */
export const reach = (p) => void keep(at(p));

export const poly = (points, fill, width = LINE) =>
  `<path d="M${points.map(pair).join("L")}Z" fill="${fill}" stroke="${INK}" stroke-width="${width}" stroke-linejoin="round"/>`;
export const line = (points, width = LINE, colour = INK) =>
  `<path d="M${points.map(pair).join("L")}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** A white part keeps white faces and a grey side, so it never reads as see-through. */
export const PAPER = { top: WHITE, left: WHITE, right: "#d9ded6" };
const tones = (c) => (typeof c === "string" ? { top: mix(c, WHITE, 0.32), left: c, right: mix(c, INK, 0.26) } : c);

export function box(x, y, z, w, d, h, colour, width = LINE) {
  const t = tones(colour);
  return (
    poly([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]], t.left, width) +
    poly([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]], t.right, width) +
    poly([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]], t.top, width)
  );
}

/** A rectangle lying on a face: `faceY` on the face that looks down-left, `faceX` on the one that looks down-right. */
export const faceY = (y, x0, x1, z0, z1, fill, width = 1.2) => poly([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], fill, width);
export const faceX = (x, y0, y1, z0, z1, fill, width = 1.2) => poly([[x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1]], fill, width);

/** The object's own shadow on the ground. */
export const shadow = (x, y, w, d) =>
  `<path d="M${[[x, y], [x + w, y], [x + w, y + d], [x, y + d]].map((p) => at(p).map(num).join(" ")).join("L")}Z" fill="${INK}" opacity=".14"/>`;

/** The points of a circle standing on the plane y, from one clock angle to another (0 is up, 90 is right). */
export function dial(cx, y, cz, r, from = 0, to = 360) {
  const points = [];
  for (let a = from; a <= to; a += 6) points.push([cx + r * Math.sin((a * Math.PI) / 180), y, cz + r * Math.cos((a * Math.PI) / 180)]);
  return points;
}

/** A circle lying flat, seen from the corner: an ellipse half again as wide as it's tall. */
const oval = (r) => [r * Math.sqrt(1.5), r * Math.sqrt(0.5)];

/** A disc lying flat at the height z. */
export function disc(cx, cy, z, r, fill, width = LINE) {
  const [x, y] = at([cx, cy, z]);
  const [rx, ry] = oval(r);
  keep([x - rx, y - ry]);
  keep([x + rx, y + ry]);
  return `<ellipse cx="${num(x)}" cy="${num(y)}" rx="${num(rx)}" ry="${num(ry)}" fill="${fill}" stroke="${INK}" stroke-width="${width}"/>`;
}

/** A shape already on the page's own points (what `outline` returns). */
export const flat = (points, fill, width = LINE) =>
  `<path d="M${points.map(keep).join("L")}Z" fill="${fill}" stroke="${INK}" stroke-width="${width}" stroke-linejoin="round"/>`;

/** An upright round part: its side in two tones, then its top. */
export function drum(cx, cy, z, r, h, colour, width = LINE) {
  const t = tones(colour);
  const [x, y] = at([cx, cy, z]);
  const [rx, ry] = oval(r);
  const [l, m, e, foot, head] = [x - rx, x, x + rx, y, y - h].map(num);
  const arc = `A${num(rx)} ${num(ry)} 0 0`;
  keep([x - rx, y + ry]);
  const side = `M${l} ${foot}${arc} 0 ${e} ${foot}V${head}${arc} 1 ${l} ${head}Z`;
  return (
    `<path d="${side}" fill="${t.left}"/><path d="M${m} ${num(y + ry)}${arc} 0 ${e} ${foot}V${head}${arc} 1 ${m} ${num(y - h + ry)}Z" fill="${t.right}"/>` +
    `<path d="${side}" fill="none" stroke="${INK}" stroke-width="${width}" stroke-linejoin="round"/>` +
    disc(cx, cy, z + h, r, t.top, width)
  );
}

/** A round part standing on the plane y, `deep` thick: its rim, then its face. */
export const wheel = (cx, y, cz, r, deep, face, rim = mix(face, INK, 0.22)) =>
  flat(outline([...dial(cx, y - deep, cz, r), ...dial(cx, y, cz, r)]), rim) + poly(dial(cx, y, cz, r), face);

/** The outline around a set of points on the page. */
export function outline(points) {
  const p = points.map(at).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const out = [];
    for (const q of list) {
      while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half([...p].reverse())];
}

/** A place the pointer can choose (PictureMotion's show-near): one shows at a time. */
export const place = (svg, shown) => `<g data-spot-item=""${shown ? "" : ' display="none"'}>${svg}</g>`;
