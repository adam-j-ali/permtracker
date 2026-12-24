/**
 * The month's five social posters, 1080x1350, one per step of the road: a bold picture, one figure, the step, the
 * figure's source and day, and the site's address. Nothing is posted: the files are written to a folder.
 *
 *   ~/.claude/skills/site-forge/scripts/solo-headless.sh node scripts/social_posters.mjs [data.json] [out-folder]
 *
 * Next month: put each figure, its source and the page it was read from in scripts/data/social_posters.json.
 * Nothing here works a figure out.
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
const font = inline("fonts/space-grotesk-700.ttf", "font/ttf");

const card = (c) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(c.step)}</title><style>
@font-face { font-family: "Space Grotesk"; font-weight: 700; src: url(${font}); }
* { box-sizing: border-box; margin: 0; }
body { width: 1080px; height: 1350px; padding: 40px; background: #fafafa; color: #0a0a0a; font-family: "Space Grotesk", sans-serif; font-weight: 700; }
main { height: 100%; display: flex; flex-direction: column; border: 4px solid #0a0a0a; background: #fff; }
header { display: flex; justify-content: space-between; align-items: flex-start; gap: 32px; padding: 32px 40px; border-bottom: 4px solid #0a0a0a; }
h1 { font-size: 64px; line-height: 1.05; white-space: nowrap; }
header p { max-width: 420px; text-align: right; font-size: 26px; line-height: 1.3; }
.picture { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 24px; }
.picture img { width: 100%; height: 100%; object-fit: contain; }
.answer { padding: 32px 40px; border-top: 4px solid #0a0a0a; }
.answer .figure { margin: 0; font-size: ${c.figure.length > 9 ? 150 : 176}px; line-height: 1; white-space: nowrap; }
.answer p { margin-top: 16px; font-size: 40px; line-height: 1.25; }
footer { padding: 24px 40px; background: #2ecc40; border-top: 4px solid #0a0a0a; font-size: 36px; }
</style><main>
<header><h1>${esc(c.step)}</h1><p>${esc(c.source)}</p></header>
<div class="picture"><img alt="" src="${inline(`images/bold/${c.picture}.svg`, "image/svg+xml")}"></div>
<div class="answer"><p class="figure">${esc(c.figure)}</p><p>${esc(c.line)}</p></div>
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
