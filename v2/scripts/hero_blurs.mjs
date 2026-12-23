/**
 * The tiny copy an article's hero picture sits on until the picture arrives: 8px wide, about 150 bytes. Written to
 * src/lib/content/heroBlurs.json, read only by the article header (a server component, one picture per page; a list
 * of cards keeps the flat tint). Run after adding or changing a hero: `node scripts/hero_blurs.mjs`.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const used = new Set();
for (const file of readdirSync("content", { recursive: true }).filter((f) => f.endsWith(".mdx"))) {
  const src = readFileSync(join("content", file), "utf8").match(/^image: *"?(\/images\/content\/heroes\/[^"\n]+)/m)?.[1];
  if (src) used.add(src);
}
const out = {};
for (const src of [...used].sort()) {
  const small = await sharp(join("public", src)).resize(8).webp({ quality: 40 }).toBuffer();
  out[src] = `data:image/webp;base64,${small.toString("base64")}`;
}
writeFileSync("src/lib/content/heroBlurs.json", JSON.stringify(out, null, 0).replaceAll('","', '",\n"') + "\n");
console.log(Object.keys(out).length);
