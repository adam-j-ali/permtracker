/**
 * The site's small colour pictures. `node scripts/bold-pictures/build.mjs` writes one SVG a picture under
 * public/images/bold/ and their sizes and ground colours to src/lib/boldPictures.ts.
 *
 * The rules: one clear object a picture, whole at 112 pixels; full colour with a dark ink edge; one lime part; a quiet
 * tinted ground, set by the page so it follows the theme. One part answers the mouse (src/components/ui/picture-motion.tsx).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  AMBER, BLUE, GREEN, INK, LIME, PAPER, STONE, TEAL, WHITE, YELLOW,
  at, box, dial, disc, drawnPoints, drum, faceX, faceY, line, mix, num, outline, place, poly, reach, shadow, startFrame, wheel,
} from "./draw.mjs";

const V2 = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** A wall calendar of twelve months; the lime one stands out from the page. */
function month() {
  let s = shadow(-6, -2, 72, 30) + box(0, 6, 0, 60, 16, 5, STONE) + box(3, 8, 5, 54, 9, 50, PAPER);
  s += faceY(17, 3, 57, 43, 55, AMBER, 1.6) + poly([[3, 8, 55], [57, 8, 55], [57, 17, 55], [3, 17, 55]], mix(AMBER, WHITE, 0.35));
  s += faceX(57, 8, 17, 43, 55, mix(AMBER, INK, 0.26), 1.6);
  for (const x of [15, 30, 45]) s += line([[x, 12.5, 55], [x, 12.5, 60], [x, 17, 60], [x, 17, 51]], 2.2);
  const cells = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      const [x, z] = [7 + col * 12, 31 - row * 11.2];
      const decided = row * 4 + col < 5;
      s += faceY(17, x, x + 9.5, z, z + 8.6, decided ? mix(LIME, WHITE, 0.55) : mix(YELLOW, WHITE, 0.45), 0.9);
      cells.push([x, z]);
    }
  }
  return s + cells.map(([x, z], i) => place(box(x - 1.2, 17, z - 1.2, 12, 5, 11, LIME, 1.5), i === 6)).join("");
}

/** A standing clock, most of its face passed; the hand points at the pointer. */
function wait() {
  const [cx, cz, front] = [30, 36, 20];
  const f = (a, r) => [cx + r * Math.sin((a * Math.PI) / 180), front, cz + r * Math.cos((a * Math.PI) / 180)];
  let s = shadow(2, 6, 54, 22) + box(8, 8, 0, 44, 14, 6, STONE) + box(26.5, 11.5, 60, 7, 6, 8, STONE) + box(23, 10, 67, 14, 9, 6, LIME);
  const rim = outline([...dial(cx, 9, cz, 27), ...dial(cx, front, cz, 27)]);
  s += `<path d="M${rim.map((p) => p.map(num).join(" ")).join("L")}Z" fill="${mix(AMBER, INK, 0.22)}" stroke="${INK}" stroke-width="1.6"/>`;
  s += poly(dial(cx, front, cz, 27), AMBER) + poly(dial(cx, front, cz, 21.5), WHITE, 1.4);
  s += poly([[cx, front, cz], ...dial(cx, front, cz, 18.5, 0, 225)], YELLOW, 1.1);
  for (let a = 0; a < 360; a += 30) s += line([f(a, 18.8), f(a, 21)], a % 90 ? 1 : 2);
  const [px, py] = at([cx, front, cz]).map(num);
  // Drawn flat, then laid on the clock's face by the matrix, so turning the hand turns it on the face.
  return (
    s +
    `<g transform="matrix(.866 .5 0 1 ${px} ${py})"><g data-spot-aim="225" transform="rotate(225)"><path d="M-2.3 5L-1.5 -17.5H1.5L2.3 5Z" fill="${INK}" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/></g><circle r="3.4" fill="${LIME}" stroke="${INK}" stroke-width="1.4"/></g>`
  );
}

/** A ruler in four parts with a flag on it; the flag slides to the pointer. */
function date() {
  const parts = [BLUE, AMBER, GREEN, TEAL];
  let s = shadow(-34, -2, 96, 26) + parts.map((c, i) => box(-32 + i * 23, 2, 0, 23, 18, 9, c)).join("");
  parts.forEach((_, i) => {
    for (let k = 1; k < 4; k++) s += line([[-32 + i * 23 + k * 5.75, 20, 9], [-32 + i * 23 + k * 5.75, k === 2 ? 12 : 15, 9]], 1);
  });
  const x = 26;
  const [ex, ey] = at([x, 9, 9]).map(num);
  const step = (dx) => at([dx, 0, 0]).map(num).join(" ");
  // room above for the flag at the far end of its run
  reach([x - 42, 9, 48]);
  return (
    s +
    `<g data-spot-slide="${step(-42)};${step(27)}"><ellipse cx="${ex}" cy="${ey}" rx="8" ry="4.4" fill="${WHITE}" stroke="${INK}" stroke-width="1.6"/>` +
    line([[x, 9, 9], [x, 9, 48]], 3.4) +
    poly([[x, 9, 48], [x - 24, 9, 48], [x - 17.5, 9, 40.5], [x - 24, 9, 33], [x, 9, 33]], LIME) +
    "</g>"
  );
}

/** An open envelope with a bell on it; the letter rises as the pointer comes near. */
function email() {
  const dark = (share) => mix(BLUE, INK, share);
  let s = shadow(-4, 0, 70, 26) + box(0, 4, 0, 62, 14, 5, STONE);
  s += box(3, 6, 5, 56, 10, 38, { top: dark(0.35), left: dark(0.2), right: dark(0.4) });
  s += `<g data-spot-lift="0 -7">${box(9, 9, 12, 44, 3, 46, PAPER)}${faceY(12, 14, 30, 48, 52, LIME, 1)}${faceY(12, 40, 49, 43.5, 52, AMBER, 1)}${line([[14, 12, 42], [36, 12, 42]])}${line([[14, 12, 36], [42, 12, 36]])}</g>`;
  s += poly([[3, 16, 5], [59, 16, 5], [59, 16, 43], [31, 16, 21], [3, 16, 43]], BLUE) + poly([[59, 6, 5], [59, 16, 5], [59, 16, 43], [59, 6, 43]], dark(0.28));
  s += line([[3, 16, 5], [25, 16, 25.5]]) + line([[59, 16, 5], [37, 16, 25.5]]);
  const [x, y] = at([59, 16, 45]);
  return (
    s +
    `<circle cx="${num(x)}" cy="${num(y)}" r="9" fill="${LIME}" stroke="${INK}" stroke-width="1.8"/>` +
    `<path d="M${num(x - 4)} ${num(y + 2.6)}h8c-1.4-1.2-1.3-2.6-1.3-4.2a2.7 2.7 0 0 0-5.4 0c0 1.6.1 3-1.3 4.2zM${num(x - 1)} ${num(y + 4.4)}h2" fill="${INK}" stroke="${INK}" stroke-width="1" stroke-linejoin="round"/>`
  );
}

/** Two office towers under a magnifying glass; the glass follows the pointer. */
function employer() {
  let s = shadow(-8, -6, 58, 50) + box(-6, -4, 0, 52, 44, 4, STONE) + box(0, 2, 4, 22, 22, 62, mix(BLUE, WHITE, 0.12)) + box(18, 6, 4, 24, 28, 40, mix(BLUE, WHITE, 0.55));
  for (let r = 0; r < 5; r++) for (const x of [3, 12.5]) s += faceY(24, x, x + 6.5, 14 + r * 10, 20 + r * 10, r === 3 ? YELLOW : WHITE, 1);
  for (let r = 0; r < 3; r++) for (const x of [21, 31.5]) s += faceY(34, x, x + 7, 14 + r * 10, 20 + r * 10, (r + x) % 2 ? YELLOW : WHITE, 1);
  for (let r = 0; r < 3; r++) for (const y of [9, 17.5, 26]) s += faceX(42, y, y + 5.5, 14 + r * 10, 20 + r * 10, (r * 3 + y) % 4 ? WHITE : YELLOW, 1);
  s += faceY(34, 26, 34, 4, 12, LIME, 1.4);
  const [x, y] = at([10, 34, 40]);
  const c = `cx="${num(x)}" cy="${num(y)}" r="13.5"`;
  return (
    s +
    `<g data-spot-follow="9 7"><path d="M${num(x + 9.5)} ${num(y + 9.5)}l12 12" stroke="${INK}" stroke-width="9" stroke-linecap="round"/><path d="M${num(x + 11)} ${num(y + 11)}l10.5 10.5" stroke="${LIME}" stroke-width="5" stroke-linecap="round"/>` +
    `<circle ${c} fill="#fff" fill-opacity=".38" stroke="${INK}" stroke-width="6"/><circle ${c} fill="none" stroke="#fff" stroke-width="2.4"/></g>`
  );
}

/** Three steps up to a green card; the pin stands on the step nearest the pointer. */
function after() {
  let s = shadow(-6, -4, 74, 40);
  for (const [x, colour, h] of [[0, TEAL, 36], [21, GREEN, 24], [42, AMBER, 12]]) {
    s += box(x, 0, 0, 21, 30, h, colour) + poly([[x + 17.5, 0, h], [x + 21, 0, h], [x + 21, 30, h], [x + 17.5, 30, h]], mix(colour, WHITE, 0.62), 1);
  }
  s += box(1, 6, 36, 17, 9, 3.5, STONE) + box(0, 9, 39.5, 20, 3.2, 24, LIME) + faceY(12.2, 2.5, 8.5, 48, 58.5, WHITE, 1.2);
  s += line([[11, 12.2, 57], [17, 12.2, 57]], 1.8) + line([[11, 12.2, 52.5], [17, 12.2, 52.5]], 1.8) + line([[2.8, 12.2, 44.5], [17, 12.2, 44.5]], 1.8);
  const pin = ([x, h], i) => {
    const [a, b] = at([x, 16, h]);
    return place(
      `<ellipse cx="${num(a)}" cy="${num(b)}" rx="6" ry="3.2" fill="${INK}" opacity=".25"/><path d="M${num(a)} ${num(b - 1)}c-9-10-7.5-19 0-19s9 9 0 19z" fill="${YELLOW}" stroke="${INK}" stroke-width="1.7"/><circle cx="${num(a)}" cy="${num(b - 12.6)}" r="2.9" fill="${WHITE}" stroke="${INK}" stroke-width="1.3"/>`,
      i === 0,
    );
  };
  return s + [[50.5, 12], [29.5, 24]].map(pin).join("");
}

const RED = "#DC2626";
const LEATHER = "#B4632A";
/** Laid on a standing face (the plane y) or on a flat top (the height z), so what's drawn flat turns on that face. */
const onFace = (p, svg) => `<g transform="matrix(.866 .5 0 1 ${at(p).map(num).join(" ")})">${svg}</g>`;
const onTop = (p, svg) => `<g transform="matrix(.866 .5 -.866 .5 ${at(p).map(num).join(" ")})">${svg}</g>`;

/** A compass lying open; its needle points at the pointer. */
function compass() {
  let s = shadow(0, 0, 60, 60) + drum(28, 28, 0, 29, 11, AMBER) + disc(28, 28, 11, 23.5, WHITE, 1.4);
  for (let a = 0; a < 360; a += 45) {
    const p = (r) => [28 + r * Math.cos((a * Math.PI) / 180), 28 + r * Math.sin((a * Math.PI) / 180), 11];
    s += line([p(18), p(21.5)], a % 90 ? 1.2 : 2.6);
  }
  const needle = `<g data-spot-aim="315" transform="rotate(315)"><path d="M-5 0L0 -18L5 0Z" fill="${RED}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/><path d="M-5 0L0 18L5 0Z" fill="${WHITE}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/><circle r="3" fill="${LIME}" stroke="${INK}" stroke-width="1.4"/></g>`;
  return s + onTop([28, 28, 11.6], needle);
}

/** A rubber stamp over a stamped letter; the stamp lifts as the pointer comes near. */
function stamp() {
  let s = shadow(-8, -4, 76, 62) + box(-6, -2, 0, 72, 56, 4, PAPER);
  for (const y of [6, 13, 20]) s += line([[2, y, 4], [y === 20 ? 26 : 44, y, 4]], 2, "#9AA39A");
  s += poly([[26, 24, 4], [58, 24, 4], [58, 46, 4], [26, 46, 4]], mix(LIME, WHITE, 0.62), 1.6) + line([[33, 35, 4], [39, 41, 4], [51, 29, 4]], 3, mix(GREEN, INK, 0.2));
  return s + `<g data-spot-lift="0 -9">${box(24, 22, 17, 34, 24, 6, INK)}${box(22, 20, 23, 38, 28, 9, LIME)}${drum(41, 34, 32, 5.5, 14, AMBER)}${drum(41, 34, 46, 10, 9, AMBER)}</g>`;
}

/** Four case files on a moving belt; the lime one is the file nearest the pointer. */
function line4() {
  let s = shadow(-12, 2, 112, 34) + box(-8, 4, 0, 104, 26, 5, STONE) + box(-10, 2, 5, 108, 30, 6, mix(INK, WHITE, 0.22));
  for (let i = 0; i < 9; i++) s += line([[-2 + i * 12, 2, 11], [-2 + i * 12, 32, 11]], 1, "#8b918a");
  const file = (i, colour) => box(-3 + i * 25, 6, 11, 17, 22, 26, colour) + faceY(28, 0.5 + i * 25, 10.5 + i * 25, 25, 32, WHITE, 1.1);
  const each = [0, 1, 2, 3].map((i) => file(i, i < 2 ? mix(YELLOW, WHITE, 0.1) : mix(YELLOW, WHITE, 0.1)));
  return s + each.map((svg, i) => svg + place(file(i, LIME), i === 1)).join("");
}

/** Four stacks of coins, each higher; the stack nearest the pointer gets the lime coin. */
function coins() {
  const s = shadow(-8, 0, 104, 34) + box(-6, 2, 0, 98, 30, 5, STONE);
  return (
    s +
    [2, 4, 6, 8]
      .map((count, i) => {
        const [x, y] = [7 + i * 24, 17];
        let stack = "";
        for (let k = 0; k < count; k++) stack += drum(x, y, 5 + k * 5, 10.5, 5, mix(AMBER, YELLOW, 0.55), 1.3);
        const z = 5 + count * 5;
        return stack + place(drum(x, y, z, 10.5, 5, LIME, 1.5), i === 3);
      })
      .join("")
  );
}

/** A green card standing in its holder; it rises as the pointer comes near. */
function card() {
  let s = shadow(-8, 0, 92, 34) + box(-6, 4, 0, 86, 26, 7, STONE);
  s += `<g data-spot-lift="0 -6">${box(0, 13, 7, 74, 5, 50, LIME)}${faceY(18, 5, 25, 24, 50, WHITE, 1.5)}${wheel(15, 18.2, 41, 5, 0.1, mix(TEAL, WHITE, 0.35))}`;
  s += poly([[7, 18, 24], [8, 18, 31], [12, 18, 34], [18, 18, 34], [22, 18, 31], [23, 18, 24]], mix(TEAL, WHITE, 0.35), 1.4);
  s += `${line([[32, 18, 48], [66, 18, 48]], 3)}${line([[32, 18, 40], [58, 18, 40]], 2.2)}${line([[32, 18, 33], [62, 18, 33]], 2.2)}${faceY(18, 5, 68, 11, 18, mix(LIME, INK, 0.3), 1.3)}</g>`;
  return s + poly([[-6, 22, 0], [80, 22, 0], [80, 22, 9], [-6, 22, 9]], WHITE) + poly([[-6, 18, 9], [80, 18, 9], [80, 22, 9], [-6, 22, 9]], WHITE) + poly([[80, 18, 0], [80, 22, 0], [80, 22, 9], [80, 18, 9]], "#c9cfc6");
}

/** A picker's crate of apples; the one nearest the pointer is the lime one. */
function crate() {
  const wood = "#C98A4B";
  let s = shadow(-6, -4, 78, 60) + box(0, 0, 0, 66, 4, 26, wood) + box(0, 4, 0, 4, 44, 26, wood);
  s += poly([[4, 4, 20], [62, 4, 20], [62, 48, 20], [4, 48, 20]], mix(wood, INK, 0.45));
  const apple = (x, y, colour) => {
    const [a, b] = at([x, y, 25]);
    return `<circle cx="${num(a)}" cy="${num(b)}" r="9.4" fill="${colour}" stroke="${INK}" stroke-width="1.6"/><path d="M${num(a)} ${num(b - 6)}q1-5 5-6" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/><circle cx="${num(a - 3.4)}" cy="${num(b - 2.6)}" r="2" fill="#fff" opacity=".7"/>`;
  };
  const spots = [[12, 12], [28, 11], [45, 12], [13, 28], [30, 27], [47, 28], [20, 42], [38, 42], [54, 42]];
  s += spots.map(([x, y], i) => apple(x, y, i % 3 === 1 ? "#F87171" : RED) + place(apple(x, y, LIME), i === 4)).join("");
  for (const z of [0, 14]) s += box(0, 48, z, 66, 4, 11, wood) + box(66, 0, z, 4, 52, 11, wood);
  return s;
}

/** A bar chart standing on a plate; the bar nearest the pointer turns lime. */
function bars() {
  const s = shadow(-8, 0, 104, 34) + box(-6, 2, 0, 98, 30, 5, STONE);
  return s + [18, 30, 24, 44, 56].map((h, i) => box(-1 + i * 18, 9, 5, 14, 15, h, BLUE) + place(box(-1 + i * 18, 9, 5, 14, 15, h, LIME), i === 4)).join("");
}

/** A stack of three books, the top one with a ribbon; it lifts as the pointer comes near. */
function books() {
  const book = (x, y, z, w, d, h, c) => box(x, y, z, w, d, 2, c) + box(x + 1, y + 1, z + 2, w - 3, d - 3, h - 4, PAPER, 1.2) + faceY(y + d - 2, x + 1, x + w - 2, z + h / 2, z + h / 2 + 0.2, INK, 0.7) + box(x, y, z + h - 2, w, d, 2, c);
  const s = shadow(-6, -4, 78, 60) + book(0, 0, 0, 66, 50, 13, TEAL) + book(5, 2, 13, 58, 44, 12, AMBER);
  return s + `<g data-spot-lift="0 -8">${book(1, 4, 25, 60, 42, 13, BLUE)}${poly([[40, 4, 38], [48, 4, 38], [48, 46, 38], [40, 46, 38]], LIME, 1.4)}${poly([[40, 46, 38], [48, 46, 38], [48, 46, 20], [44, 46, 24], [40, 46, 20]], LIME, 1.4)}</g>`;
}

/** A briefcase of case files; a file rises from it as the pointer comes near. */
function practice() {
  let s = shadow(-6, 0, 82, 40) + box(0, 6, 0, 70, 26, 44, { top: mix(LEATHER, INK, 0.45), left: mix(LEATHER, INK, 0.2), right: mix(LEATHER, INK, 0.35) });
  s += `<g data-spot-lift="0 -8">${box(8, 13, 14, 54, 3, 46, PAPER)}${box(12, 18, 14, 50, 3, 40, YELLOW)}${faceY(21, 16, 34, 47, 51, WHITE, 1)}</g>`;
  s += poly([[0, 32, 0], [70, 32, 0], [70, 32, 42], [0, 32, 42]], LEATHER) + poly([[70, 6, 0], [70, 32, 0], [70, 32, 42], [70, 6, 42]], mix(LEATHER, INK, 0.28));
  s += line([[25, 32, 34], [25, 32, 25], [45, 32, 25], [45, 32, 34]], 5.4) + line([[25, 32, 34], [25, 32, 25], [45, 32, 25], [45, 32, 34]], 2.2, mix(LEATHER, WHITE, 0.4));
  for (const x of [9, 53]) s += faceY(32, x, x + 8, 32, 40, LIME, 1.4);
  return s;
}

/** A safe with its dial; the dial's mark points at the pointer. */
function safe() {
  let s = shadow(-6, -2, 78, 60) + box(4, 6, 0, 8, 40, 5, INK) + box(54, 6, 0, 8, 40, 5, INK) + box(0, 2, 5, 66, 48, 62, mix(BLUE, INK, 0.12));
  s += faceY(50, 6, 60, 12, 61, mix(BLUE, WHITE, 0.28), 1.8) + faceY(50, 10, 56, 16, 57, mix(BLUE, WHITE, 0.45), 1.4);
  for (const z of [22, 44]) s += box(56, 50, z, 5, 3, 9, STONE, 1.3);
  s += wheel(29, 54, 37, 14.5, 4, WHITE, STONE);
  let marks = "";
  for (let a = 0; a < 360; a += 30) marks += `<path d="M0 -12.6V-9.8" stroke="${INK}" stroke-width="1.5" transform="rotate(${a})"/>`;
  return s + onFace([29, 54, 37], `${marks}<g data-spot-aim="60" transform="rotate(60)"><circle r="7.4" fill="${LIME}" stroke="${INK}" stroke-width="1.6"/><path d="M0 0V-9.4" stroke="${INK}" stroke-width="3" stroke-linecap="round"/></g>`);
}

/** An open case folder with a page in it; the page rises as the pointer comes near. */
function folder() {
  let s = shadow(-6, 0, 86, 34) + box(0, 6, 0, 74, 3, 50, mix(AMBER, INK, 0.1)) + box(4, 6, 50, 24, 3, 7, LIME);
  s += `<g data-spot-lift="0 -7">${box(7, 11, 4, 60, 2, 48, PAPER)}${line([[14, 13, 46], [44, 13, 46]], 2.6)}${line([[14, 13, 39], [58, 13, 39]], 2, "#9AA39A")}${line([[14, 13, 33], [52, 13, 33]], 2, "#9AA39A")}</g>`;
  return s + box(0, 16, 0, 74, 3, 31, AMBER) + faceY(19, 8, 32, 14, 23, WHITE, 1.3);
}

/** A drawer of case files; the file nearest the pointer is pulled up in lime, a map pin over it. */
function find() {
  let s = shadow(-6, -4, 84, 76) + box(-2, -2, 0, 74, 4, 20, BLUE) + box(-2, 2, 0, 4, 62, 20, BLUE);
  s += poly([[2, 2, 8], [70, 2, 8], [70, 64, 8], [2, 64, 8]], mix(BLUE, INK, 0.55));
  const colours = [YELLOW, mix(AMBER, WHITE, 0.12), YELLOW, mix(AMBER, WHITE, 0.12)];
  const file = (i, colour, up) => {
    const y = 8 + i * 14;
    const x = 49 - i * 14;
    return box(4, y, 8 + up, 64, 3, 33, colour) + box(x, y, 41 + up, 17, 3, 7, colour) + faceY(y + 3, x + 3, x + 14, 41 + up, 45.5 + up, WHITE, 1);
  };
  const pin = (i) => {
    const [a, b] = at([57.5 - i * 14, 9.5 + i * 14, 62]);
    return `<path d="M${num(a)} ${num(b)}c-15-16-12.5-30 0-30s15 14 0 30z" fill="${WHITE}" stroke="${INK}" stroke-width="1.9"/><circle cx="${num(a)}" cy="${num(b - 18.6)}" r="5" fill="${INK}"/>`;
  };
  reach([57.5, 9.5, 92]);
  s += colours.map((c, i) => file(i, c, 0) + place(file(i, LIME, 13) + pin(i), i === 2)).join("");
  return s + box(-2, 64, 0, 74, 4, 20, BLUE) + box(68, 2, 0, 4, 66, 20, BLUE) + faceY(68, 24, 46, 6, 14, WHITE, 1.4);
}

/** A reception bell; it leans toward the pointer. */
function bell() {
  let s = shadow(-4, 0, 66, 60) + drum(28, 28, 0, 31, 6, mix(INK, WHITE, 0.18));
  reach([28, 28, 53]);
  const [x, y] = at([28, 28, 6]);
  const p = (dx, dy) => `${num(x + dx)} ${num(y + dy)}`;
  s += `<g data-spot-follow="2.5 1.5"><path d="M${p(-32, 0)}C${p(-32, -42)} ${p(32, -42)} ${p(32, 0)}C${p(32, 17)} ${p(-32, 17)} ${p(-32, 0)}Z" fill="${YELLOW}" stroke="${INK}" stroke-width="1.8"/>`;
  s += `<path d="M${p(31, 1)}C${p(30, -38)} ${p(5, -33)} ${p(4, -31)}C${p(17, -22)} ${p(20, -4)} ${p(14, 11.6)}C${p(26, 9)} ${p(31, 5)} ${p(31, 1)}Z" fill="${mix(YELLOW, AMBER, 0.7)}"/><path d="M${p(-23, -9)}C${p(-21, -18)} ${p(-15, -24)} ${p(-9, -26)}" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/>`;
  s += `<path d="M${p(-32, 0)}C${p(-32, 17)} ${p(32, 17)} ${p(32, 0)}" fill="none" stroke="${INK}" stroke-width="1.8"/>`;
  return s + `<path d="M${p(-3.4, -31)}V${num(y - 39)}H${num(x + 3.4)}V${num(y - 31)}Z" fill="${STONE}" stroke="${INK}" stroke-width="1.6"/><ellipse cx="${num(x)}" cy="${num(y - 40)}" rx="8.4" ry="5" fill="${LIME}" stroke="${INK}" stroke-width="1.8"/></g>`;
}

/** A signpost with three arms; the arm nearest the pointer is the lime one. */
function signpost() {
  const s = shadow(4, 4, 44, 40) + drum(26, 26, 0, 18, 6, STONE) + drum(26, 26, 6, 3.6, 72, mix(LEATHER, WHITE, 0.2));
  const right = (z, c) => poly([[14, 30, z], [54, 30, z], [62, 30, z + 6.5], [54, 30, z + 13], [14, 30, z + 13]], c) + poly([[14, 27, z + 13], [54, 27, z + 13], [54, 30, z + 13], [14, 30, z + 13]], mix(c, WHITE, 0.4), 1.3);
  const left = (z, c) => poly([[30, 12, z], [30, 50, z], [30, 58, z + 6.5], [30, 50, z + 13], [30, 12, z + 13]], c) + poly([[27, 12, z + 13], [30, 12, z + 13], [30, 50, z + 13], [27, 50, z + 13]], mix(c, WHITE, 0.4), 1.3);
  const arms = [[right, 58, BLUE], [left, 40, AMBER], [right, 22, TEAL]];
  return s + arms.map(([arm, z, c], i) => arm(z, c) + place(arm(z, LIME), i === 1)).join("");
}

/** A plug and its socket; the plug slides home as the pointer comes to it. */
function plug() {
  let s = shadow(-8, 0, 60, 96) + box(-4, 0, 0, 52, 22, 50, BLUE) + faceY(22, 3, 41, 9, 43, mix(BLUE, WHITE, 0.72), 1.5);
  for (const x of [12, 26]) s += faceY(22, x, x + 6, 22, 32, INK, 1);
  const cable = [[22, 74, 23], [22, 82, 22], [22, 90, 12], [22, 96, 3], [30, 104, 3]];
  s += `<g data-spot-slide="${at([0, 4, 0]).map(num).join(" ")};${at([0, -16, 0]).map(num).join(" ")}">${line(cable, 7.6)}${line(cable, 4, mix(INK, WHITE, 0.4))}`;
  for (const x of [13, 27]) s += box(x, 30, 25, 4, 16, 4, STONE, 1.4);
  return s + box(5, 46, 9, 34, 26, 30, LIME) + faceY(72, 12, 32, 20, 28, WHITE, 1.3) + "</g>";
}

/** A parent, a child and a parent on one plate; the one nearest the pointer is the lime one. */
function family() {
  const s = shadow(-10, -2, 96, 44) + box(-8, 0, 0, 90, 38, 6, STONE);
  const person = (x, y, r, h, colour) => {
    const [a, b] = at([x, y, 6]);
    const head = b - h - r * 1.05;
    reach([x, y, 6 + h + r * 2.4]);
    const body = `M${num(a - r * 1.45)} ${num(b)}C${num(a - r * 1.5)} ${num(b - h * 0.72)} ${num(a - r * 0.9)} ${num(b - h)} ${num(a)} ${num(b - h)}S${num(a + r * 1.5)} ${num(b - h * 0.72)} ${num(a + r * 1.45)} ${num(b)}C${num(a + r * 1.2)} ${num(b + r * 0.8)} ${num(a - r * 1.2)} ${num(b + r * 0.8)} ${num(a - r * 1.45)} ${num(b)}Z`;
    const side = `M${num(a + r * 0.35)} ${num(b - h + r * 0.1)}C${num(a + r * 1.35)} ${num(b - h * 0.82)} ${num(a + r * 1.5)} ${num(b - h * 0.5)} ${num(a + r * 1.45)} ${num(b)}C${num(a + r * 1.3)} ${num(b + r * 0.45)} ${num(a + r * 0.8)} ${num(b + r * 0.6)} ${num(a + r * 0.55)} ${num(b + r * 0.6)}C${num(a + r * 0.8)} ${num(b - h * 0.4)} ${num(a + r * 0.75)} ${num(b - h * 0.75)} ${num(a + r * 0.35)} ${num(b - h + r * 0.1)}Z`;
    const skin = "#F2C79B";
    return (
      `<path d="${body}" fill="${mix(colour, WHITE, 0.12)}"/><path d="${side}" fill="${mix(colour, INK, 0.24)}"/><path d="${body}" fill="none" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>` +
      `<circle cx="${num(a)}" cy="${num(head)}" r="${num(r)}" fill="${skin}" stroke="${INK}" stroke-width="1.7"/><path d="M${num(a + r * 0.35)} ${num(head - r * 0.9)}A${num(r)} ${num(r)} 0 0 1 ${num(a + r * 0.35)} ${num(head + r * 0.9)}A${num(r * 1.5)} ${num(r * 1.5)} 0 0 0 ${num(a + r * 0.35)} ${num(head - r * 0.9)}Z" fill="${mix(skin, INK, 0.2)}"/>`
    );
  };
  const people = [
    [6, 18, 9.5, 34, BLUE],
    [66, 18, 9.5, 31, AMBER],
    [37, 24, 7.4, 20, TEAL],
  ];
  return s + people.map(([x, y, r, h, c], i) => person(x, y, r, h, c) + place(person(x, y, r, h, LIME), i === 2)).join("");
}

/** A passport on a stand; a boarding pass rises from it as the pointer comes near. */
function passport() {
  let s = shadow(-6, -2, 82, 52) + box(-4, 0, 0, 74, 46, 5, STONE);
  s += box(4, 8, 5, 56, 4, 62, mix(BLUE, INK, 0.3));
  s += `<g data-spot-lift="0 -9">${box(16, 14, 18, 26, 2.6, 62, PAPER)}${faceY(16.6, 16, 42, 68, 80, LIME, 1.4)}${line([[21, 16.6, 62], [37, 16.6, 62]], 2)}${line([[21, 16.6, 56], [32, 16.6, 56]], 2, "#9AA39A")}</g>`;
  s += box(4, 22, 5, 56, 6, 54, BLUE);
  s += onFace([32, 28, 37], `<circle r="11.5" fill="${YELLOW}" stroke="${INK}" stroke-width="1.6"/><path d="M-11.5 0H11.5M0 -11.5V11.5M0 -11.5C-7.5 -6 -7.5 6 0 11.5M0 -11.5C7.5 -6 7.5 6 0 11.5" fill="none" stroke="${INK}" stroke-width="1.3"/>`);
  return s + line([[16, 28, 18], [48, 28, 18]], 3, YELLOW) + line([[22, 28, 12], [42, 28, 12]], 2.4, YELLOW);
}

/** A framed certificate with its seal; the seal lifts toward the pointer. */
function certificate() {
  let s = shadow(-8, 0, 96, 34) + box(-6, 4, 0, 90, 24, 6, STONE) + box(0, 10, 6, 78, 5, 58, AMBER) + faceY(15, 5, 73, 11, 59, WHITE, 1.5);
  s += faceY(15, 10, 68, 47, 54, mix(BLUE, WHITE, 0.15), 1.3) + line([[18, 15, 40], [60, 15, 40]], 2.6) + line([[14, 15, 33], [64, 15, 33]], 2, "#9AA39A") + line([[14, 15, 27], [44, 15, 27]], 2, "#9AA39A") + line([[14, 15, 18], [32, 15, 18]], 2);
  const seal = `<path d="M-5.5 7L-8.5 23L-3.4 19.5L0 24L3.4 19.5L8.5 23L5.5 7Z" fill="${mix(LIME, INK, 0.25)}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/><circle r="10.5" fill="${LIME}" stroke="${INK}" stroke-width="1.7"/><circle r="6" fill="none" stroke="${INK}" stroke-width="1.3"/>`;
  return s + `<g data-spot-follow="3 3">${onFace([57, 18, 27], seal)}</g>`;
}

/** A shield on its stand; it rises as the pointer comes near. */
function shield() {
  const face = (y, grow = 0) => {
    const half = [[0, 66], [12, 62], [25, 60], [25.5, 40], [21, 24], [12, 13], [0, 7]].map(([x, z]) => [x ? x - grow : 0, z > 40 ? z - grow : z + grow]);
    return [...half.map(([x, z]) => [30 + x, y, z]), ...half.slice(1, -1).reverse().map(([x, z]) => [30 - x, y, z])];
  };
  let s = shadow(-2, 0, 66, 34) + box(0, 4, 0, 60, 26, 6, STONE);
  s += `<g data-spot-lift="0 -7"><path d="M${outline([...face(12), ...face(20)]).map((p) => p.map(num).join(" ")).join("L")}Z" fill="${mix(BLUE, INK, 0.35)}" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/>${poly(face(20), BLUE, 1.7)}`;
  s += `${poly(face(20, 5.5), mix(BLUE, WHITE, 0.72), 1.3)}${line([[19, 20, 37], [27, 20, 28], [42, 20, 48]], 9.5)}${line([[19, 20, 37], [27, 20, 28], [42, 20, 48]], 5.6, LIME)}</g>`;
  return s + box(10, 22, 6, 40, 4, 9, STONE);
}

/** Scales; the pan nearest the pointer is the lime one. */
function scales() {
  let s = shadow(-14, 6, 92, 34) + drum(34, 22, 0, 20, 6, STONE) + drum(34, 22, 6, 3.4, 58, mix(LEATHER, WHITE, 0.15)) + drum(34, 22, 64, 5.5, 6, AMBER);
  const pan = (x, colour) => {
    const top = [x, 22, 58];
    const [a, b] = at([x, 22, 28]);
    return line([top, [x - 15, 22, 28]], 1.5) + line([top, [x + 15, 22, 28]], 1.5) + `<path d="M${num(a - 16)} ${num(b)}C${num(a - 13)} ${num(b + 15)} ${num(a + 13)} ${num(b + 15)} ${num(a + 16)} ${num(b)}Z" fill="${mix(colour, INK, 0.18)}" stroke="${INK}" stroke-width="1.7"/><ellipse cx="${num(a)}" cy="${num(b)}" rx="16" ry="6.4" fill="${mix(colour, WHITE, 0.35)}" stroke="${INK}" stroke-width="1.7"/>`;
  };
  s += line([[-6, 22, 58], [74, 22, 58]], 7) + line([[-6, 22, 58], [74, 22, 58]], 3.6, AMBER);
  return s + [-6, 74].map((x, i) => pan(x, BLUE) + place(pan(x, LIME), i === 0)).join("");
}

/** `ground`: the tint the page puts behind a picture, light theme then dark. */
const AMBER_GROUND = ["#FCEBCB", "#3A2E17"];
const YELLOW_GROUND = ["#FFF3CC", "#38321A"];
const SKY_GROUND = ["#DDEBFF", "#1B2A40"];
const BLUE_GROUND = ["#D9E6FF", "#1A2744"];
const GREEN_GROUND = ["#DDF2E8", "#17322A"];

/** `act` and `pivot`: how the marked part answers the mouse (PictureMotion). */


/** A globe on its stand, a lime pin on it. */
function globe() {
  const s = shadow(2, 6, 58, 52) + drum(30, 34, 0, 21, 6, AMBER) + drum(30, 34, 6, 4, 8, mix(AMBER, INK, 0.2));
  const [cx, cy] = at([30, 34, 44]);
  reach([30, 34, 76]);
  reach([48.5, 15.5, 44]);
  reach([11.5, 52.5, 44]);
  const land = mix(GREEN, WHITE, 0.25);
  const ball =
    `<g transform="translate(${num(cx)} ${num(cy)})"><circle r="31" fill="${BLUE}" stroke="${INK}" stroke-width="1.9"/>` +
    `<path d="M-24 -13C-17 -24 -7 -28 1 -27C5 -22 -1 -19 -4 -14C-1 -9 -8 -6 -12 -2C-16 3 -20 -3 -26 -4C-27 -8 -26 -10 -24 -13Z" fill="${land}" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>` +
    `<path d="M-8 4C-1 1 8 4 10 9C8 15 3 19 0 26C-5 24 -6 17 -9 13C-12 9 -11 6 -8 4Z" fill="${land}" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>` +
    `<path d="M12 -20C18 -20 24 -13 27 -6C25 0 20 -1 17 -4C12 -5 11 -9 13 -12C10 -15 10 -18 12 -20Z" fill="${land}" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>` +
    `<path d="M9 -29.6A31 31 0 0 1 9 29.6A40 40 0 0 0 9 -29.6Z" fill="${INK}" opacity=".16"/></g>`;
  const pin = `<path d="M${num(cx + 17)} ${num(cy - 9)}c-12-13-10-25 0-25s12 12 0 25z" fill="${LIME}" stroke="${INK}" stroke-width="1.9"/><circle cx="${num(cx + 17)}" cy="${num(cy - 25)}" r="4.2" fill="${WHITE}" stroke="${INK}" stroke-width="1.4"/>`;
  return s + ball + `<g data-spot-lift="0 -8">${pin}</g>`;
}

/** A folded map with a road on it and a lime pin. */
function map() {
  const fold = [0, 11, 0, 11];
  const panel = (i, y0, y1, c) => poly([[i * 27, y0, fold[i]], [i * 27 + 27, y0, fold[i + 1]], [i * 27 + 27, y1, fold[i + 1]], [i * 27, y1, fold[i]]], c);
  let s = shadow(-3, 0, 88, 62);
  const tints = [mix(LIME, WHITE, 0.62), mix(LIME, WHITE, 0.78), mix(LIME, WHITE, 0.55)];
  for (let i = 0; i < 3; i++) s += panel(i, 0, 58, tints[i]);
  s += poly([[0, 36, 0], [27, 28, 11], [27, 46, 11], [0, 58, 0]], mix(BLUE, WHITE, 0.45), 1.2);
  const road = [[2, 12, 1], [27, 18, 11], [44, 38, 4], [54, 40, 0], [79, 46, 10.5]];
  s += line(road, 6.4) + line(road, 3.6, YELLOW);
  const [a, b] = at([54, 22, 0]);
  reach([54, 22, 44]);
  return s + `<ellipse cx="${num(a)}" cy="${num(b)}" rx="6" ry="3" fill="${INK}" opacity=".3"/><g data-spot-lift="0 -7"><path d="M${num(a)} ${num(b)}c-19-20-16-38 0-38s19 18 0 38z" fill="${LIME}" stroke="${INK}" stroke-width="2"/><circle cx="${num(a)}" cy="${num(b - 24)}" r="6.4" fill="${WHITE}" stroke="${INK}" stroke-width="1.7"/></g>`;
}

/** A desk calculator; the key nearest the pointer is lime. */
function calculator() {
  let s = shadow(-5, -4, 70, 92) + box(0, 0, 0, 58, 82, 11, BLUE);
  s += poly([[6, 6, 11], [52, 6, 11], [52, 24, 11], [6, 24, 11]], mix(TEAL, WHITE, 0.72), 1.5) + line([[34, 20, 11], [46, 20, 11]], 2.6) + line([[27, 20, 11], [30, 20, 11]], 2.6);
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 3; c++) {
      const key = (fill) => box(6 + c * 16, 30 + r * 12.5, 11, 13, 9.5, 5, fill, 1.3);
      s += key(c === 2 ? AMBER : PAPER) + place(key(LIME), r === 3 && c === 2);
    }
  return s;
}

/** A winners' stand: first, second, third. */
function podium() {
  const s = shadow(-8, 2, 100, 40) + box(-5, 5, 0, 92, 34, 5, STONE);
  const digits = { 1: [[-3, 4], [0, 7], [0, -7]], 2: [[-4, 4], [0, 7], [4, 4], [-4, -7], [4, -7]], 3: [[-4, 7.5], [4, 7.5], [0, 3.5], [4, 0], [0, -3], [-4, -1]] };
  const step = (x, h, n, c) => box(x, 10, 5, 26, 24, h, c) + line(digits[n].map(([a, z]) => [x + 13 + a, 34, h - 7 + z]), 3, n === 1 ? INK : WHITE);
  const steps = [[1, 28, 2, BLUE], [27, 46, 1, YELLOW], [53, 18, 3, TEAL]];
  return s + steps.map(([x, h, n, c], i) => step(x, h, n, c) + place(step(x, h, n, LIME), i === 1)).join("");
}

/** Two newspapers, the top one with a lime picture. */
function news() {
  const paper = (z) => box(0, 0, z, 76, 58, 6, PAPER) + faceY(58, 2, 74, z + 2.6, z + 2.8, INK, 0.7);
  let top = paper(6) + line([[7, 9, 12], [69, 9, 12]], 5) + line([[7, 16, 12], [69, 16, 12]], 1.4);
  top += poly([[7, 23, 12], [35, 23, 12], [35, 50, 12], [7, 50, 12]], LIME, 1.5) + poly([[10, 47, 12], [18, 34, 12], [24, 42, 12], [28, 38, 12], [32, 47, 12]], mix(GREEN, INK, 0.1), 1.2);
  for (const y of [25, 32, 39, 46]) top += line([[42, y, 12], [y === 46 ? 58 : 69, y, 12]], 2.2, "#8b948a");
  return shadow(-6, -4, 90, 70) + paper(0) + `<g data-spot-lift="0 -7">${top}</g>`;
}

/** A judge's gavel over its block. */
function gavel() {
  const s = shadow(-2, 2, 84, 52) + drum(24, 30, 0, 22, 9, mix(LEATHER, INK, 0.1)) + disc(24, 30, 9, 15, mix(LEATHER, WHITE, 0.35), 1.3);
  const wood = mix(LEATHER, WHITE, 0.12);
  const hammer = box(9, 8, 17, 30, 6, 26, YELLOW) + box(12, 14, 20, 24, 10, 20, wood) + box(10, 24, 18, 28, 9, 24, LIME) + box(36, 25, 27, 50, 7, 7, AMBER) + box(12, 33, 20, 24, 10, 20, wood) + box(9, 43, 17, 30, 6, 26, YELLOW);
  return s + `<g data-spot-lift="0 -8">${hammer}</g>`;
}

/** A courthouse; the lime column is the one nearest the pointer. */
function court() {
  const roof = mix(AMBER, INK, 0.08);
  let s = shadow(-10, -4, 84, 60) + box(-6, 0, 0, 76, 54, 5, STONE) + box(-2, 0, 5, 68, 47, 5, STONE) + box(4, 2, 10, 56, 24, 36, mix(BLUE, WHITE, 0.55));
  s += faceY(26, 24, 40, 10, 34, mix(BLUE, INK, 0.35), 1.4) + faceY(26, 9, 17, 18, 32, YELLOW, 1.1) + faceY(26, 47, 55, 18, 32, YELLOW, 1.1);
  const column = (x, colour) => box(x - 4.5, 32, 10, 9, 9, 3, colour, 1.3) + drum(x, 36.5, 13, 3, 29, colour, 1.4) + box(x - 4.5, 32, 42, 9, 9, 3, colour, 1.3);
  s += [5, 23, 41, 59].map((x, i) => column(x, WHITE) + place(column(x, LIME), i === 1)).join("") + box(-2, 0, 45, 68, 44, 7, YELLOW);
  const slope = (x, colour) => poly([[x, 0, 52], [x, 44, 52], [32, 44, 73], [32, 0, 73]], colour);
  s += slope(-2, mix(roof, WHITE, 0.32)) + slope(66, mix(roof, INK, 0.2));
  return s + poly([[-2, 44, 52], [66, 44, 52], [32, 44, 73]], roof) + poly([[10, 44, 54.5], [54, 44, 54.5], [32, 44, 68]], mix(YELLOW, WHITE, 0.45), 1.2);
}

/** A graduation cap with a lime tassel. */
function cap() {
  const navy = { top: mix(BLUE, INK, 0.35), left: mix(BLUE, INK, 0.55), right: mix(BLUE, INK, 0.68) };
  const s = shadow(-2, 0, 78, 72) + drum(36, 36, 0, 23, 20, { top: navy.left, left: navy.left, right: navy.right });
  const board = box(0, 0, 22, 72, 72, 5, navy) + disc(36, 36, 27, 4, LIME, 1.5);
  const cord = [[36, 36, 27.5], [66, 50, 27.5], [73, 53, 26], [73, 53, 8]];
  return s + `<g data-spot-lift="0 -7">${board}${line(cord, 5)}${line(cord, 2.6, LIME)}${box(70, 50, -4, 6, 6, 13, LIME, 1.4)}</g>`;
}

/** A plane seen from above one corner, its shadow under it. */
function plane() {
  const shape = [[88, 40], [82, 35], [58, 34], [38, 4], [28, 4], [38, 34], [16, 35], [8, 22], [1, 22], [6, 40], [1, 58], [8, 58], [16, 45], [38, 46], [28, 76], [38, 76], [58, 46], [82, 45]];
  const layer = (z, fill, width) => poly(shape.map(([x, y]) => [x, y, z]), fill, width);
  const flatShadow = `<path d="M${shape.map(([x, y]) => at([x + 4, y + 4, 0]).map(num).join(" ")).join("L")}Z" fill="${INK}" opacity=".16"/>`;
  let body = layer(22, mix(BLUE, INK, 0.25), 3);
  for (let z = 23; z < 29; z++) body += layer(z, mix(BLUE, INK, 0.1), 0);
  body += layer(29, WHITE, 1.7) + poly([[82, 35, 29], [88, 40, 29], [82, 45, 29], [76, 45, 29], [76, 35, 29]], LIME, 1.4) + line([[20, 40, 29], [70, 40, 29]], 2, "#9AA39A");
  body += poly([[4, 40, 29], [18, 40, 29], [6, 40, 46], [0, 40, 46]], BLUE, 1.6);
  return flatShadow + `<g data-spot-follow="5 4">${body}</g>`;
}

/** An office box packed with someone's things: a plant, a folder, a frame. */
function belongings() {
  const carton = mix(LEATHER, WHITE, 0.3);
  let s = shadow(-6, -2, 86, 62) + poly([[0, 0, 0], [70, 0, 0], [70, 0, 34], [0, 0, 34]], mix(carton, INK, 0.35)) + poly([[0, 0, 0], [0, 48, 0], [0, 48, 34], [0, 0, 34]], mix(carton, INK, 0.28));
  s += box(38, 6, 6, 26, 3, 50, BLUE) + faceY(9, 43, 59, 40, 51, WHITE, 1.2) + box(34, 18, 6, 30, 3, 40, YELLOW);
  const [a, b] = at([18, 24, 34]);
  reach([18, 24, 66]);
  const leaf = (r) => `<path transform="rotate(${r} ${num(a)} ${num(b)})" d="M${num(a)} ${num(b)}c-9-10-8-24 0-32c8 8 9 22 0 32z" fill="${LIME}" stroke="${INK}" stroke-width="1.6"/>`;
  s += `<g data-spot-lift="0 -7">${leaf(-38)}${leaf(38)}${leaf(0)}${drum(18, 24, 14, 11, 18, RED)}</g>`;
  s += poly([[0, 48, 0], [70, 48, 0], [70, 48, 34], [0, 48, 34]], carton) + poly([[70, 0, 0], [70, 48, 0], [70, 48, 34], [70, 0, 34]], mix(carton, INK, 0.2));
  return s + faceY(48, 25, 45, 20, 26, INK, 1.2) + line([[8, 48, 9], [30, 48, 9]], 2.2, mix(carton, INK, 0.45));
}

/** Two gold rings through each other on a small cushion, one with a lime stone that rises to the pointer. */
function rings() {
  let s = shadow(-6, -2, 84, 64) + box(0, 0, 0, 72, 54, 12, mix(BLUE, WHITE, 0.25)) + poly([[5, 5, 12], [67, 5, 12], [67, 49, 12], [5, 49, 12]], mix(BLUE, WHITE, 0.72), 1.2);
  const [ax, ay] = at([26, 30, 27]);
  const [bx, by] = at([46, 24, 27]);
  const [rx, ry] = [19, 21];
  reach([26, 30, 58]);
  reach([46, 24, 66]);
  const arc = (x, y, from, to) => {
    const p = (a) => `${num(x + rx * Math.cos(a))} ${num(y + ry * Math.sin(a))}`;
    return `M${p(from)}A${rx} ${ry} 0 ${to - from > Math.PI ? 1 : 0} 1 ${p(to)}`;
  };
  const band = (d, colour) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="9.6" stroke-linecap="butt"/><path d="${d}" fill="none" stroke="${colour}" stroke-width="6.4" stroke-linecap="butt"/>`;
  const whole = (x, y) => arc(x, y, 0, Math.PI) + arc(x, y, Math.PI, 2 * Math.PI).replace(/^M[^A]*/, "");
  const gem = `<g data-spot-lift="0 -6"><path d="M${num(bx - 9)} ${num(by - ry - 10)}l5-6h8l5 6l-9 11z" fill="${LIME}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/><path d="M${num(bx - 9)} ${num(by - ry - 10)}h18" fill="none" stroke="${INK}" stroke-width="1.2"/></g>`;
  s += band(whole(ax, ay), YELLOW) + band(whole(bx, by), mix(YELLOW, WHITE, 0.35));
  // The first ring's right side again, over the second one's left: that's what links them.
  return s + band(arc(ax, ay, -0.95, 0.1), YELLOW) + gem;
}

/** A fingerprint reader: a blue box, its lime glass with a print on it. */
function fingerprint() {
  let s = shadow(-6, -2, 84, 74) + box(0, 0, 0, 72, 64, 16, BLUE);
  const [cx, cy, z] = [36, 32, 16];
  const ring = (r, from, to) => {
    const points = [];
    for (let a = from; a <= to; a += 8) points.push([cx + r * 0.82 * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180), z]);
    return line(points, 2.4);
  };
  s += poly([[8, 6, z], [64, 6, z], [64, 58, z], [8, 58, z]], mix(LIME, WHITE, 0.25), 1.4);
  const print = ring(4, 0, 250) + ring(9.5, 30, 330) + ring(15, -60, 235) + ring(20.5, 20, 160) + ring(20.5, 185, 345);
  return s + `<g data-spot-lift="0 -4">${print}</g>` + faceY(64, 10, 30, 5, 11, YELLOW, 1.2) + faceY(64, 36, 42, 5, 11, WHITE, 1.2);
}

/** An interview: two people across a desk, the answer in a lime bubble. */
function interview() {
  const person = (x, y, colour, skin) => {
    const [hx, hy] = at([x, y, 47]);
    reach([x, y, 58]);
    return drum(x, y, 0, 11, 34, colour) + `<circle cx="${num(hx)}" cy="${num(hy)}" r="9.5" fill="${skin}" stroke="${INK}" stroke-width="1.6"/>`;
  };
  let s = shadow(-14, -6, 92, 60) + person(6, 22, BLUE, "#F0B48A");
  s += box(24, 2, 0, 22, 42, 20, AMBER) + poly([[28, 12, 20], [41, 12, 20], [41, 30, 20], [28, 30, 20]], WHITE, 1.2) + line([[31, 17, 20], [31, 26, 20]], 1.2) + line([[35, 17, 20], [35, 26, 20]], 1.2);
  s += person(66, 22, YELLOW, "#8A5A3C");
  const [bx, by] = at([66, 22, 72]);
  reach([76, 0, 86]);
  return s + `<g data-spot-lift="0 -6"><path d="M${num(bx - 6)} ${num(by)}h30v-19h-38v19h3l-3 9z" fill="${LIME}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/><path d="M${num(bx - 7)} ${num(by - 12.5)}h25M${num(bx - 7)} ${num(by - 6.5)}h16" stroke="${INK}" stroke-width="2" stroke-linecap="round"/></g>`;
}

/** A phone standing up, its front at `y + 7`: a coloured case, a white screen and three rows of a case list on it. */
function handset(x, y, base, colour, rows) {
  let s = box(x, y, base, 27, 7, 52, colour) + faceY(y + 7, x + 2.6, x + 24.4, base + 5.5, base + 47.5, WHITE, 1.3);
  s += faceY(y + 7, x + 2.6, x + 24.4, base + 39.5, base + 47.5, mix(colour, WHITE, 0.45), 1.1) + line([[x + 10, y + 7, base + 49.8], [x + 17, y + 7, base + 49.8]], 1.6);
  rows.forEach((c, i) => {
    const z = base + 31 - i * 9.5;
    s += faceY(y + 7, x + 5, x + 10.5, z, z + 5.5, c, 1) + line([[x + 13, y + 7, z + 3.6], [x + 22 - i * 2, y + 7, z + 3.6]], 1.6);
  });
  return s;
}

/** A tick on a round badge, over the point given. */
function badge(p) {
  const [x, y] = at(p);
  reach([p[0] - 9, p[1], p[2] + 9]);
  reach([p[0] + 9, p[1], p[2] + 9]);
  return `<circle cx="${num(x)}" cy="${num(y)}" r="9.5" fill="${LIME}" stroke="${INK}" stroke-width="1.8"/><path d="M${num(x - 4.4)} ${num(y + 0.3)}l3.1 3.3 5.8-6.6" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
}

/** Three phones side by side on steps, one tick between them; the tick sits on the phone nearest the pointer. */
function phones() {
  const three = [[0, 6, BLUE, [YELLOW, AMBER, STONE]], [31, 13, TEAL, [LIME, YELLOW, AMBER]], [62, 6, AMBER, [YELLOW, STONE, TEAL]]];
  let s = shadow(-10, -4, 108, 40);
  for (const [x, h, colour] of three) s += box(x - 2, 0, 0, 31, 26, h, mix(colour, WHITE, 0.55));
  for (const [x, h, colour, rows] of three) s += handset(x, 9, h, colour, rows);
  return s + three.map(([x, h], i) => place(badge([x + 25, 16, h + 50]), i === 1)).join("");
}

/** One phone with a case's news on it; the news card rises. */
function phone() {
  let s = shadow(-10, -4, 62, 40) + box(-6, 0, 0, 40, 28, 5, STONE) + handset(0, 9, 5, BLUE, [YELLOW, AMBER, STONE]);
  return s + `<g data-spot-lift="0 -6">${box(-7, 19, 22, 30, 4, 15, LIME)}${faceY(23, -4, 2.5, 26, 33, WHITE, 1.1)}${line([[6, 23, 31.5], [19, 23, 31.5]], 2)}${line([[6, 23, 27], [15, 23, 27]], 2)}</g>`;
}

const PICTURES = [
  { name: "phones", act: "show-near", body: phones, ground: SKY_GROUND },
  { name: "phone", act: "lift", body: phone, ground: GREEN_GROUND },
  { name: "month", act: "show-near", body: month, ground: AMBER_GROUND },
  { name: "wait", act: "aim", body: wait, ground: YELLOW_GROUND },
  { name: "date", act: "slide", pivot: at([26, 9, 9]), body: date, ground: SKY_GROUND },
  { name: "email", act: "lift", body: email, ground: BLUE_GROUND },
  { name: "employer", act: "follow", body: employer, ground: SKY_GROUND },
  { name: "after", act: "show-near", body: after, ground: GREEN_GROUND },
  { name: "compass", act: "aim", body: compass, ground: SKY_GROUND },
  { name: "stamp", act: "lift", body: stamp, ground: GREEN_GROUND },
  { name: "queue", act: "show-near", body: line4, ground: YELLOW_GROUND },
  { name: "coins", act: "show-near", body: coins, ground: AMBER_GROUND },
  { name: "card", act: "lift", body: card, ground: GREEN_GROUND },
  { name: "crate", act: "show-near", body: crate, ground: YELLOW_GROUND },
  { name: "bars", act: "show-near", body: bars, ground: BLUE_GROUND },
  { name: "books", act: "lift", body: books, ground: SKY_GROUND },
  { name: "practice", act: "lift", body: practice, ground: AMBER_GROUND },
  { name: "safe", act: "aim", body: safe, ground: BLUE_GROUND },
  { name: "folder", act: "lift", body: folder, ground: AMBER_GROUND },
  { name: "find", act: "show-near", body: find, ground: SKY_GROUND },
  { name: "bell", act: "follow", body: bell, ground: YELLOW_GROUND },
  { name: "signpost", act: "show-near", body: signpost, ground: GREEN_GROUND },
  { name: "family", act: "show-near", body: family, ground: YELLOW_GROUND },
  { name: "passport", act: "lift", body: passport, ground: SKY_GROUND },
  { name: "certificate", act: "follow", body: certificate, ground: BLUE_GROUND },
  { name: "shield", act: "lift", body: shield, ground: GREEN_GROUND },
  { name: "scales", act: "show-near", body: scales, ground: AMBER_GROUND },
  { name: "globe", act: "lift", body: globe, ground: SKY_GROUND },
  { name: "map", act: "lift", body: map, ground: BLUE_GROUND },
  { name: "calculator", act: "show-near", body: calculator, ground: YELLOW_GROUND },
  { name: "podium", act: "show-near", body: podium, ground: SKY_GROUND },
  { name: "news", act: "lift", body: news, ground: BLUE_GROUND },
  { name: "gavel", act: "lift", body: gavel, ground: SKY_GROUND },
  { name: "court", act: "show-near", body: court, ground: SKY_GROUND },
  { name: "cap", act: "lift", body: cap, ground: AMBER_GROUND },
  { name: "plane", act: "follow", body: plane, ground: SKY_GROUND },
  { name: "belongings", act: "lift", body: belongings, ground: YELLOW_GROUND },
  { name: "rings", act: "lift", body: rings, ground: YELLOW_GROUND },
  { name: "fingerprint", act: "lift", body: fingerprint, ground: GREEN_GROUND },
  { name: "interview", act: "lift", body: interview, ground: SKY_GROUND },
  { name: "plug", act: "slide", pivot: at([22, 59, 24]), body: plug, ground: BLUE_GROUND },
];

/** Every picture is one shape, so any two sit side by side; the object fills it. */
const [WIDTH, HEIGHT] = [276, 200];
/** The part of the drawing shown: everything drawn, with room for the line around it and for a top part to rise. */
function frame(drawing) {
  const rise = Number(/data-spot-lift="0 -([\d.]+)"/.exec(drawing)?.[1] ?? 0);
  const xs = drawnPoints().map(([x]) => x);
  const ys = drawnPoints().map(([, y]) => y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys) - rise, Math.max(...ys)];
  let [w, h] = [x1 - x0 + 6, y1 - y0 + 6];
  if (w / h < WIDTH / HEIGHT) w = (h * WIDTH) / HEIGHT;
  else h = (w * HEIGHT) / WIDTH;
  return [(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - h / 2, w, h].map((v) => v.toFixed(1)).join(" ");
}

const dir = join(V2, "public", "images", "bold");
mkdirSync(dir, { recursive: true });
const rows = PICTURES.map(({ name, act, pivot, body, ground }) => {
  startFrame();
  const drawing = body();
  const from = pivot ? ` data-pivot="${pivot.map(num).join(" ")}"` : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" id="bold-${name}" width="${WIDTH}" height="${HEIGHT}" viewBox="${frame(drawing)}" data-spot-act="${act}"${from}>${drawing}</svg>\n`;
  writeFileSync(join(dir, `${name}.svg`), svg);
  console.log(name, `${(svg.length / 1024).toFixed(1)} KB`);
  return `  ${name}: { width: ${WIDTH}, height: ${HEIGHT}, src: "/images/bold/${name}.svg", ground: ["${ground[0]}", "${ground[1]}"] },`;
});
writeFileSync(
  join(V2, "src", "lib", "boldPictures.ts"),
  `/**
 * The site's small colour pictures. Written by scripts/bold-pictures/build.mjs, with the SVGs under public/images/bold/:
 * change the drawing there. \`ground\` is the tint the page puts behind a picture, light theme then dark.
 */
export const BOLD_PICTURES = {
${rows.join("\n")}
} as const satisfies Record<string, { width: number; height: number; src: string; ground: readonly [string, string] }>;

export type BoldPictureName = keyof typeof BOLD_PICTURES;
`,
);
