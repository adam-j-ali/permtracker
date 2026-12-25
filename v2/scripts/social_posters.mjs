/**
 * The month's five social posters, 1080x1350, one per step of the road: a bold picture, one figure, the step, the
 * figure's source and day, and the site's address. Nothing is posted: the files are written to a folder.
 *
 *   ~/.claude/skills/site-forge/scripts/solo-headless.sh node scripts/social_posters.mjs [data.json] [out-folder] [base]
 *
 * Next month: put each figure, its day and its page in scripts/data/social_posters.json. Before drawing, each page is
 * read from the live site (or `base`) and must still print every sentence in the card's `says`, with the figure and
 * the day in it; one that doesn't stops the whole run. Nothing here works a figure out.
 */
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(readFileSync(process.argv[2] ?? join(root, "scripts/data/social_posters.json"), "utf8"));
const out = resolve(process.argv[3] ?? join(root, "test-results/social-posters"));
const inline = (file, type) => `data:${type};base64,${readFileSync(join(root, "public", file)).toString("base64")}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const base = process.argv[4] ?? "https://permtracker.app";

/** "December 24, 2026" as the card prints it. */
const short = (day) => day?.replace(/^(\w{3})\w*/, "$1");
const fill = (text, c) => text.replaceAll("{figure}", c.figure).replaceAll("{long}", c.day).replaceAll("{day}", short(c.day));
/** Every match gone, the ones a removal leaves behind too. */
const without = (text, pattern) => {
  let before;
  do {
    before = text;
    text = text.replace(pattern, "");
  } while (text !== before);
  return text;
};
/** The page as a reader sees its words: no scripts or tags, one space between words. */
const words = (html) =>
  without(html.replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/g, " "), /<!--[\s\S]*?-->/g)
    .replace(/<\/?(a|span|strong|b|em|time)\b[^>]*>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .replace(/ ([,.:])/g, "$1");

for (const c of data.cards) {
  const res = await fetch(base + c.page);
  if (!res.ok) throw new Error(`${c.file}: ${c.page} answered ${res.status}`);
  const text = words(await res.text());
  for (const says of c.says) {
    if (!text.includes(fill(says, c))) throw new Error(`${c.file}: ${c.page} no longer says "${fill(says, c)}"`);
  }
}
const grounds = readFileSync(join(root, "src/lib/boldPictures.ts"), "utf8");
/** The picture's own light tint, the one the site puts behind it. */
const ground = (name) => {
  const found = grounds.match(new RegExp(`^  ${name}: .*ground: \\["(#[0-9A-Fa-f]{6})"`, "m"));
  if (!found) throw new Error(`no tint for the picture "${name}"`);
  return found[1];
};
const font = inline("fonts/space-grotesk-700.ttf", "font/ttf");

const card = (c) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(c.step)}</title><style>
@font-face { font-family: "Space Grotesk"; font-weight: 700; src: url(${font}); }
* { box-sizing: border-box; margin: 0; }
body { width: 1080px; height: 1350px; padding: 40px; background: #fafafa; color: #0a0a0a; font-family: "Space Grotesk", sans-serif; font-weight: 700; }
main { height: 100%; display: flex; flex-direction: column; border: 4px solid #0a0a0a; background: #fff; }
header { padding: 32px 40px; border-bottom: 4px solid #0a0a0a; }
h1 { font-size: 72px; line-height: 1.05; white-space: nowrap; }
.picture { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 24px; background: ${ground(c.picture)}; }
.picture img { width: 100%; height: 100%; object-fit: contain; }
.answer { padding: 32px 40px; border-top: 4px solid #0a0a0a; }
.figure { font-size: ${c.figure.length > 9 ? 150 : 176}px; line-height: 1; white-space: nowrap; }
.answer .line { margin-top: 16px; font-size: 40px; line-height: 1.25; }
.answer .source { margin-top: 20px; font-size: 26px; line-height: 1.3; white-space: nowrap; }
footer { padding: 24px 40px; background: #2ecc40; border-top: 4px solid #0a0a0a; font-size: 36px; }
</style><main>
<header><h1>${esc(c.step)}</h1></header>
<div class="picture"><img alt="" src="${inline(`images/bold/${c.picture}.svg`, "image/svg+xml")}"></div>
<div class="answer"><p class="figure">${esc(c.figure)}</p><p class="line">${esc(c.line)}</p><p class="source">${esc(fill(c.source, c))}</p></div>
<footer>permtracker.app</footer>
</main></html>`;

mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
for (const c of data.cards) {
  await page.setContent(card(c), { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  const over = await page.evaluate(() => [...document.querySelectorAll("h1, p, main")].some((e) => e.scrollWidth > e.clientWidth + 1) || document.body.scrollHeight > 1350);
  if (over) throw new Error(`${c.file}: the words don't fit the card`);
  await page.screenshot({ path: join(out, `${c.file}.png`) });
}
await browser.close();
console.log(`${data.cards.length} posters in ${out}`);
