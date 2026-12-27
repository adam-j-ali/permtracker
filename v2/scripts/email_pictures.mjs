#!/usr/bin/env node
/**
 * The drawings the emails carry, as PNGs: mail apps show no SVG. Each is one of the site's own bold drawings
 * (public/images/bold), centred on a clear 104 by 84 canvas at three times its size, in a small palette.
 *
 *   node scripts/email_pictures.mjs        # writes public/images/email/<name>.png
 *
 * Run it after a drawing changes or `EmailPicture` (src/emails/components/EmailHero.tsx) gains a name. The site must
 * serve a new file before Convex sends an email that names it.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const root = join(import.meta.dirname, "..");
const hero = await readFile(join(root, "src/emails/components/EmailHero.tsx"), "utf8");
const names = [...hero.match(/export type EmailPicture =([\s\S]*?);/)[1].matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
const [W, H] = ["WIDTH", "HEIGHT"].map((k) => 3 * Number(hero.match(new RegExp(`PICTURE_${k} = (\\d+)`))[1]));

await mkdir(join(root, "public/images/email"), { recursive: true });
for (const name of names) {
  const png = await sharp(join(root, `public/images/bold/${name}.svg`), { density: 300 })
    .resize(W, H, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ palette: true, quality: 90, effort: 10 })
    .toBuffer();
  await writeFile(join(root, `public/images/email/${name}.png`), png);
  console.log(`${name}.png ${(png.length / 1024).toFixed(1)} KB`);
}
