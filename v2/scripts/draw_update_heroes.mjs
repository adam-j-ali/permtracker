/**
 * Every update post's header file, drawn from the site's own colour picture its frontmatter names (`picture`,
 * src/lib/boldPictures.ts): 1600x1200 on the picture's light ground, so the share card, Google's crops and the related
 * cards show the same picture the page opens on.
 *
 *     node scripts/draw_update_heroes.mjs            every update post
 *     node scripts/draw_update_heroes.mjs <slug>     one of them
 *     node scripts/draw_update_heroes.mjs guides/<slug> <picture>   a guide with no photograph, drawn the same way
 *
 * It writes the file, its line in scripts/article-heroes.json, and the post's imageAlt and imageCredit. Then
 * `python3 scripts/make_hero_crops.py` and `node scripts/hero_blurs.mjs` make the copies. The corrections log has no picture.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import matter from "gray-matter";
import sharp from "sharp";

const ROOT = join(fileURLToPath(import.meta.url), "../..");
const POSTS = join(ROOT, "content/changelog");
const GUIDE = /^guides\/(.+)$/;
const SPEC = join(ROOT, "scripts/article-heroes.json");
const WHOLE = join(ROOT, "src/lib/content/whole-heroes.json");
const WIDTH = 1600;
const HEIGHT = 1200;
/** Inside the 1600x900 and 1200x1200 crops, with room around it. */
const DRAWN = 1120;
/** A picture's own frame leaves out part of its shadow: this much more on each side holds it whole. */
const ROOM = 0.1;
export const CREDIT = "Drawing: PERM Tracker";

/** What each picture shows, for someone who can't see it. */
export const SHOWS = {
  phones: "Three phones showing lists, the middle one ticked",
  phone: "A phone with a green message popping out of its screen",
  month: "A wall calendar with one day raised in green",
  wait: "A stopwatch",
  date: "A ruler with a green flag planted partway along it",
  email: "A letter coming out of a blue envelope, with a bell beside it",
  employer: "Two office buildings under a magnifying glass",
  after: "Steps climbing to a green card",
  compass: "A compass",
  stamp: "A rubber stamp pressing a green mark onto paper",
  queue: "Boxes in line on a conveyor, one of them green",
  coins: "Stacks of coins, each taller than the last",
  card: "A green card standing in a holder",
  crate: "A wooden crate of apples",
  bars: "Five columns of a chart, the last one green",
  books: "A stack of books with a green bookmark",
  practice: "An open briefcase holding case files",
  safe: "A blue safe with a dial",
  folder: "An open folder with a page inside",
  find: "A drawer of folders with a map pin on the green one",
  bell: "A desk bell",
  signpost: "A signpost with three arrows",
  family: "Two adults and a child",
  passport: "A passport with a boarding pass tucked inside",
  certificate: "A framed certificate with a green ribbon",
  shield: "A shield with a green tick",
  scales: "A pair of scales",
  globe: "A globe with a map pin",
  map: "A folded map with a pin and a route",
  calculator: "A calculator",
  podium: "A winners' podium with first place in green",
  news: "A folded newspaper",
  gavel: "A judge's gavel",
  court: "A courthouse with four columns, one of them green",
  cap: "A graduation cap",
  plane: "An airplane",
  belongings: "A box of desk belongings: a plant, a mug and files",
  rings: "Two wedding rings on a cushion",
  fingerprint: "A fingerprint scanner",
  interview: "Two people talking across a desk",
  plug: "A plug going into a socket",
};

const source = readFileSync(join(ROOT, "src/lib/boldPictures.ts"), "utf8");
const grounds = Object.fromEntries([...source.matchAll(/^ {2}(\w+): \{.*ground: \["(#[0-9A-F]{6})"/gim)].map((m) => [m[1], m[2]]));

const only = process.argv.slice(2);
const spec = JSON.parse(readFileSync(SPEC, "utf8"));
const whole = new Set(JSON.parse(readFileSync(WHOLE, "utf8")));
let drawn = 0;
const [first, chosen] = only;
const guide = first?.match(GUIDE)?.[1];
const targets = guide
  ? [{ type: "guides", slug: guide }]
  : readdirSync(POSTS).filter((f) => f.endsWith(".mdx")).map((f) => ({ type: "changelog", slug: f.slice(0, -4) }));
for (const { type, slug } of targets) {
  const path = join(ROOT, "content", type, `${slug}.mdx`);
  const text = readFileSync(path, "utf8");
  const picture = guide ? chosen : matter(text).data.picture;
  if (!picture || (!guide && only.length && !only.includes(slug))) continue;
  if (!grounds[picture] || !SHOWS[picture]) throw new Error(`${slug}: no picture called "${picture}"`);
  const svg = readFileSync(join(ROOT, "public/images/bold", `${picture}.svg`), "utf8").replace(/viewBox="([^"]+)"/, (_, box) => {
    const [x, y, w, h] = box.split(" ").map(Number);
    return `viewBox="${[x - w * ROOM, y - h * ROOM, w * (1 + 2 * ROOM), h * (1 + 2 * ROOM)].join(" ")}"`;
  });
  const art = await sharp(Buffer.from(svg), { density: 420 }).resize({ width: Math.round(DRAWN * (1 + 2 * ROOM)) }).png().toBuffer({ resolveWithObject: true });
  const src = `/images/content/heroes/${type}/${slug}.webp`;
  await sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background: grounds[picture] } })
    .composite([{ input: art.data, left: (WIDTH - art.info.width) / 2, top: Math.round((HEIGHT - art.info.height) / 2) }])
    .webp({ quality: 90 })
    .toFile(join(ROOT, "public", src));
  spec[`${type}/${slug}`] = { drawing: picture, credit: CREDIT, alt: SHOWS[picture] };
  whole.delete(src);
  const line = (name, value) => (t) => {
    const at = new RegExp(`^${name}: .*$`, "m");
    if (!at.test(t)) throw new Error(`${slug}: no ${name} line`);
    return t.replace(at, () => `${name}: ${JSON.stringify(value)}`);
  };
  const next = [line("imageAlt", SHOWS[picture]), line("imageCredit", CREDIT), (t) => t.replace(/^image(Source|Position): .*\n/gm, "")].reduce((t, f) => f(t), text);
  if (next !== text) writeFileSync(path, next);
  drawn++;
}
writeFileSync(SPEC, `${JSON.stringify(spec, null, 2)}\n`);
writeFileSync(WHOLE, `${JSON.stringify([...whole], null, 1)}\n`);
console.log(`${drawn} drawn`);
