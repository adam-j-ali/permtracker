/**
 * The flat drawing of each of the site's small colour pictures, for a step in a sequence, a state (done, now, not yet)
 * or a picture about 64 pixels wide; everywhere else the 3D one (build.mjs) is the site's picture. `node scripts/bold-pictures/flat.mjs`
 * writes one SVG a picture under public/images/flat/, under the same names as the 3D ones.
 *
 * The rules: the same object as its 3D picture, seen straight on, whole at 64 pixels; an ink edge, two or three colours
 * and one lime part. The colours are the stops' own (src/components/uscis/stop-art.css).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const INK = "#141414", W = "#fff", B = "#0066ff", NAVY = "#0450c1", S = "#7db3ff", L = "#2ecc40", LG = "#a9e5b0", A = "#f2a531", Y = "#ffd84d", R = "#e8604a", T = "#d5d2c8", K = "#e9b68f", K2 = "#8f5f43", WOOD = "#c98f62", BARK = "#a9673f", TEAL = "#2f938e", CREAM = "#fbefc2";

const p = (d, fill = "none", more = "") => `<path d="${d}" fill="${fill}"${more && ` ${more}`}/>`;
const r = (x, y, w, h, fill, rx = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"${rx ? ` rx="${rx}"` : ""} fill="${fill}"/>`;
const c = (x, y, rad, fill) => `<circle cx="${x}" cy="${y}" r="${rad}" fill="${fill}"/>`;
const thick = (d, width, colour) => p(d, "none", `stroke-width="${width + 4.4}"`) + p(d, "none", `stroke="${colour}" stroke-width="${width}"`);
const pin = (x, y, k = 1) => `<g transform="translate(${x} ${y}) scale(${k})">${p("M0 0C-8-10-12-15-12-21a12 12 0 0 1 24 0C12-15 8-10 0 0Z", L)}${c(0, -21, 4.4, W)}</g>`;
const bust = (x, y, k, skin, coat) => p(`M${x - 12 * k} ${y}V${y - 18 * k}a${12 * k} ${12 * k} 0 0 1 ${24 * k} 0V${y}Z`, coat) + c(x, y - 39 * k, 8 * k, skin);
const ground = (from, to, y = 71) => p(`M${from} ${y}H${to}`);

const DRAWINGS = {
  after: () => r(15, 55, 26, 16, A) + r(41, 41, 26, 30, TEAL) + r(67, 27, 26, 44, B) + pin(28, 53, 0.8) + r(68, 6, 24, 17, W) + r(68, 6, 24, 5, L) + p("M73 16.500h6M83 16.500h4") + ground(9, 101),
  bars: () => [[17, 20, S], [33, 32, S], [49, 26, S], [65, 40, B], [81, 54, L]].map(([x, h, f]) => r(x, 71 - h, 12, h, f)).join("") + ground(9, 101),
  bell: () => c(55, 11, 4, A) + p("M55 13c-14 0-20 10-20 23v13l-7 10h54l-7-10V36c0-13-6-23-20-23Z", Y) + p("M46 59a9 9 0 0 0 18 0Z", A) + c(75, 20, 8, L),
  belongings: () => r(58, 12, 11, 30, Y) + r(71, 17, 13, 26, B) + r(74.5, 21, 6, 8, W) + p("M39 40V22M39 28c-9-1-12-8-12-14 9 0 12 7 12 14ZM39 25c0-8 4-14 13-14 0 8-4 14-13 14Z", L) + r(27, 42, 56, 29, WOOD) + r(22, 35, 66, 9, BARK) + r(35, 52, 17, 9, W),
  books: () => r(20, 54, 66, 16, B) + r(74, 57.5, 12, 9, W) + r(28, 38, 60, 16, A) + r(76, 41.5, 12, 9, W) + r(18, 22, 62, 16, S) + r(68, 25.5, 12, 9, W) + p("M34 22h10v23l-5-4-5 4Z", L),
  calculator: () => r(32, 7, 46, 66, B) + r(38, 13, 34, 13, W) + p("M58 19.500h8") + [0, 1, 2].flatMap((j) => [0, 1, 2].map((i) => r(38 + i * 12.5, 32 + j * 12.5, 9, 8, i === 2 ? (j === 2 ? L : A) : W))).join(""),
  cap: () => p("M32 42v17c0 8 46 8 46 0V42Z", NAVY) + p("M55 13 101 33 55 53 9 33Z", B) + p("M55 33l31 6v18") + r(81.5, 56, 9, 13, L),
  card: () => r(17, 13, 76, 54, W) + r(17, 13, 76, 12, L) + r(25, 33, 23, 26, S) + c(36.5, 42, 5, K) + p("M28 59c0-12 17-12 17 0Z", B) + p("M56 36h28M56 46h28M56 56h16"),
  certificate: () => r(14, 10, 82, 54, A) + r(21, 17, 68, 40, W) + p("M30 27h32M30 36h42M30 45h20") + p("M69 56l-4 18 10-5 10 5-4-18Z", L) + c(75, 49, 10, L) + c(75, 49, 4, W),
  coins: () => [[14, 2], [36, 4], [58, 6], [80, 8]].flatMap(([x, n]) => Array.from({ length: n }, (_, i) => r(x, 64 - i * 7, 17, 7, x === 80 && i === n - 1 ? L : i % 2 ? A : Y, 3))).join("") + ground(8, 103),
  compass: () => c(55, 40, 32, A) + c(55, 40, 24.5, W) + p("M55 19v4M55 57v4M34 40h4M72 40h4") + p("M64 24 60 45 50 35Z", R) + p("M46 56 50 35 60 45Z", T) + c(55, 40, 3.4, L),
  court: () => r(26, 32, 58, 30, S) + r(49, 38, 12, 24, B) + [26, 41, 60, 75].map((x, i) => r(x, 32, 9, 30, i === 1 ? L : W)).join("") + p("M55 6 95 27H15Z", A) + r(17, 26, 76, 7, Y) + r(17, 61, 76, 6, T) + r(10, 67, 90, 7, T),
  crate: () => c(42, 23, 9, R) + c(65, 23, 9, R) + c(31, 32, 9, R) + c(54, 31, 9, L) + c(77, 32, 9, R) + p("M54 22l3-6M31 23l2-5M77 23l2-5") + r(19, 38, 72, 33, WOOD) + p("M19 49h72M19 60h72") + r(19, 38, 8, 33, BARK) + r(83, 38, 8, 33, BARK),
  date: () => [[10, B], [32.5, A], [55, S], [77.5, TEAL]].map(([x, f]) => r(x, 46, 22.5, 18, f)).join("") + p("M17 46v6M25 46v9M40 46v6M47 46v9M62 46v6M85 46v6M92 46v9") + p("M71 46V11", "none", 'stroke-width="3.4"') + p("M71 11h25l-6 8 6 8H71Z", L),
  email: () => r(18, 21, 68, 47, S) + p("M18 21l34 28 34-28Z", B) + p("M18 68l24-27M86 68 62 41") + c(86, 21, 12, L) + p("M80.500 24.500h11M82 24v-4a4 4 0 0 1 8 0v4M85 28h2"),
  employer: () => r(24, 10, 34, 61, B) + r(58, 31, 28, 40, S) + [0, 1, 2].flatMap((j) => [0, 1].map((i) => r(30 + i * 13, 17 + j * 13, 8, 7, W))).join("") + [0, 1].flatMap((j) => [0, 1].map((i) => r(64 + i * 10, 38 + j * 12, 6, 6, W))).join("") + r(36, 57, 11, 14, L) + ground(12, 98),
  family: () => bust(32, 71, 1.12, K, B) + bust(79, 71, 1.02, K2, A) + bust(56, 71, 0.72, K, L) + ground(9, 101),
  find: () => p("M15 19h22l6 7h38v43H15Z", A) + p("M15 35h66v34H15Z", Y) + p("M23 45h17M23 54h11") + p("m76 58 15 14", "none", 'stroke-width="6.5"') + c(64, 46, 17, W) + r(54, 41, 20, 5, L) + p("M54 52h13"),
  fingerprint: () => r(25, 6, 60, 68, S, 4) + r(33, 14, 44, 52, W) + p("M39 46v-6a16 16 0 0 1 32 0v8M45 55V40a10 10 0 0 1 20 0v16M51 59V40a4 4 0 0 1 8 0v20") + p("M33 48h44", "none", `stroke="${L}" stroke-width="4.4"`),
  folder: () => p("M18 16h24l6 8h44v47H18Z", A) + r(29, 9, 50, 40, W) + p("M37 18h20M37 26h34") + r(65, 5, 10, 14, L) + p("M18 35h74v36H18Z", Y),
  gavel: () => `<g transform="rotate(-38 48 34)">${r(44, 40, 8, 40, A)}${r(28, 18, 40, 23, BARK)}${r(43, 18, 10, 23, L)}${r(23, 15, 8, 29, A)}${r(65, 15, 8, 29, A)}</g>` + r(14, 63, 38, 9, BARK) + r(20, 56, 26, 7, WOOD),
  globe: () => p("M55 58v10") + r(37, 66, 36, 7, A) + c(55, 33, 27, B) + p("M44 8c7 2 12 6 10 12s-9 4-11 9 5 8 2 14-6 4-9 6C30 45 28 39 28 33c0-12 7-21 16-25ZM71 21c5 0 8 2 10 5 2 12-3 21-10 26-5-3-1-8-5-11s-3-18 5-20Z", L),
  interview: () => p("M42 5h32v18H61l-7 7v-7H42Z", L) + bust(27, 60, 1.05, K, B) + bust(85, 60, 1.05, K2, Y) + r(10, 54, 90, 9, A) + p("M21 63v10M89 63v10", "none", 'stroke-width="4.4"'),
  map: () => p("M12 20l28-9v52l-28 9Z", LG) + p("M40 11l30 9v52l-30-9Z", W) + p("M70 20l28-9v52l-28 9Z", LG) + thick("M20 58c14-2 12-16 24-16s14 14 28 12 12-16 18-26", 3.4, Y) + pin(57, 45, 1.15),
  month: () => r(26, 13, 58, 59, W) + r(26, 13, 58, 15, A) + p("M39 8v10M55 8v10M71 8v10") + [0, 1, 2].flatMap((j) => [0, 1, 2, 3].map((i) => r(32 + i * 12.2, 34 + j * 12, 9, 8, j * 4 + i === 6 ? L : j * 4 + i < 6 ? LG : CREAM))).join(""),
  news: () => p("M80 26h13v38a7 7 0 0 1-14 0Z", T) + p("M17 9h64v54c0 5 2 8 6 8H24c-5 0-7-3-7-8Z", W) + p("M25 19h48", "none", 'stroke-width="5"') + r(25, 29, 24, 19, S) + p("M25 48l8-9 6 6 4-4 6 7Z", L) + p("M56 32h17M56 40h17M56 48h17M25 58h48"),
  passport: () => r(42, 4, 34, 60, W) + r(63, 1, 9, 16, L) + r(30, 11, 46, 62, B, 3) + p("M42 36a11 11 0 1 0 22 0a11 11 0 1 0-22 0M42 36h22M53 25c-6 6-6 16 0 22 6-6 6-16 0-22M43 59h20", "none", `stroke="${Y}" stroke-width="2.6"`),
  phone: () => r(35, 4, 40, 72, B, 5) + r(40, 12, 30, 54, W) + p("M46 20h18M46 27h10M46 58h18") + r(27, 33, 56, 18, L) + p("M35 39.500h26M35 45h14"),
  phones: () => r(10, 17, 26, 53, S, 3) + r(14, 23, 18, 38, W) + r(74, 17, 26, 53, A, 3) + r(78, 23, 18, 38, W) + r(40, 7, 30, 66, B, 4) + r(45, 15, 20, 47, W) + p("M18 31h10M18 39h10M18 47h6M82 31h10M82 39h10M82 47h6M49 25h12M49 34h12M49 43h8") + c(70, 11, 9.5, L) + p("m65.800 11 3 3 5.600-6"),
  plane: () => p("M49 33 38 14h10l21 19Z", S) + p("M20 35 10 15h12l17 20Z", B) + p("M9 42c0-6 8-9 18-9h45c14 0 27 5 30 11-3 5-13 7-24 7H27C16 51 9 48 9 42Z", W) + p("M84 34.500c9 2 16 5.500 18 9.500-1.500 2.600-5 4.300-10 5.400Z", L) + p("M44 44 28 69h13l28-25Z", B) + p("M41 40h.1M50 40h.1M59 40h.1M68 40h.1", "none", 'stroke-width="4"'),
  plug: () => p("M5 40h15") + p("M44 23H31a17 17 0 0 0 0 34h13Z", L) + p("M44 33h13M44 47h13", "none", 'stroke-width="4.4"') + r(66, 13, 36, 54, B) + r(74, 23, 20, 34, W) + p("M81 33h6M81 47h6", "none", 'stroke-width="4.4"'),
  podium: () => r(14, 43, 27, 28, S) + r(41, 27, 28, 44, L) + r(69, 52, 27, 19, TEAL) + p("M55 3l3.600 7.300 8 1.200-5.800 5.600 1.400 8L55 21.300 47.800 25l1.400-8-5.800-5.600 8-1.200Z", Y) + p("M52 41l4-3v15M24 53a4 4 0 1 1 7 3l-7 7h8M79.500 57h6.500l-4 4c5 0 5 6 0 6-2 0-3-1-3-2", "none", 'stroke-width="2.8"') + ground(8, 102),
  practice: () => r(31, 13, 34, 28, W) + p("M38 21h18") + r(58, 9, 20, 30, L) + r(17, 32, 76, 39, BARK) + p("M42 32v-5h26v5", "none", 'stroke-width="4"') + p("M17 49h76") + r(48, 43, 14, 12, Y),
  queue: () => [[18, K, S], [42.7, K2, L], [67.3, K, S], [92, K2, S]].map(([x, skin, coat]) => bust(x, 71, 0.9, skin, coat)).join("") + ground(4, 106),
  rings: () => thick("M20 47a21 21 0 1 0 42 0a21 21 0 1 0-42 0", 5.5, Y) + thick("M48 47a21 21 0 1 0 42 0a21 21 0 1 0-42 0", 5.5, A) + thick("M55 31a21 21 0 0 1 6.900 13", 5.5, Y) + p("M59 12l5-7h10l5 7-10 13Z", L) + p("M59 12h20"),
  safe: () => r(32, 66, 10, 8, T) + r(68, 66, 10, 8, T) + r(21, 8, 68, 60, B) + r(29, 16, 52, 44, S) + c(55, 38, 15, W) + p("M55 23v5M55 48v5M40 38h5M65 38h5") + c(55, 38, 5, L) + p("M89 22h4v10h-4M89 44h4v10h-4", T),
  scales: () => p("M55 14v52", "none", 'stroke-width="5"') + r(38, 65, 34, 8, T) + p("M22 21h66", "none", 'stroke-width="4"') + p("M22 21 11 46M22 21l11 25M88 21 77 46M88 21l11 25") + p("M8 46h28c0 15-28 15-28 0Z", L) + p("M74 46h28c0 15-28 15-28 0Z", S) + c(55, 14, 5.5, A),
  shield: () => p("M55 4l31 10v22c0 19-13 31-31 39-18-8-31-20-31-39V14Z", B) + p("M55 13l22 7v16c0 14-9 23-22 29-13-6-22-15-22-29V20Z", S) + thick("m44 38 8 8 15-17", 5, L),
  signpost: () => r(51.500, 5, 7, 67, BARK) + p("M24 12h48l11 9-11 9H24Z", B) + p("M86 37H38l-11 9 11 9h48Z", L) + ground(35, 75, 72),
  stamp: () => r(17, 53, 76, 19, W) + r(33, 58, 44, 9, LG) + p("M43 14a12 10 0 0 1 24 0c0 8-5 10-5 20H48c0-10-5-12-5-20Z", A) + r(32, 33, 46, 13, L) + p("M30 53h50"),
  wait: () => r(50, 2, 10, 10, L) + p("M77.5 20.5 82.5 15.5", "none", 'stroke-width="4.4"') + c(55, 43, 31, A) + c(55, 43, 23.5, W) + p("M55 43V19.500a23.500 23.500 0 1 1-20.400 35.200Z", Y) + p("M55 43V27M55 43 44 49.500", "none", 'stroke-width="3.6"') + c(55, 43, 3, INK),
};

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "public", "images", "flat");
mkdirSync(dir, { recursive: true });
for (const [name, draw] of Object.entries(DRAWINGS)) {
  const body = draw().replace(/(\.\d*?[1-9])0+(?=\D)/g, "$1");
  writeFileSync(join(dir, `${name}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" width="276" height="200" viewBox="0 0 110 80" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round">${body}</svg>\n`);
}
console.log(`${Object.keys(DRAWINGS).length} flat pictures`);
