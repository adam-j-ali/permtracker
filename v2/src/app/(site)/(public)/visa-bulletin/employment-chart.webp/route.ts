import sharp from "sharp";

import { getNewestBulletin } from "@/lib/db/bulletin";
import { loadCardFonts } from "@/lib/cardKit";
import { roadBulletinSheet } from "@/lib/roadBulletin";
import { renderRoadBulletin } from "@/lib/roadBulletinImage";

/**
 * GET /visa-bulletin/employment-chart.webp: the newest bulletin's employment chart, as State prints it, for the
 * homepage road's bulletin stop (lib/roadBulletin.ts says why it's drawn rather than captured). Lossless WebP in
 * 16 grays like the road's other documents: about 42 KB, where the drawn PNG is 160.
 *
 * Built on its first request and kept six hours, like the share pictures. A bulletin that can't be read, or lacks
 * its first categories, throws instead of answering, so a failed rebuild keeps the last good picture.
 */

export const dynamic = "force-static";
export const revalidate = 21600;

const CACHE = "public, max-age=3600, s-maxage=21600, stale-while-revalidate=86400";

export async function GET() {
  const newest = await getNewestBulletin();
  if (!newest) throw new Error("[visa-bulletin/employment-chart] the archive holds no bulletin");
  const image = renderRoadBulletin(roadBulletinSheet(newest.month, newest.finalAction), await loadCardFonts());
  const grays = await sharp(Buffer.from(await image.arrayBuffer())).greyscale().png({ palette: true, colours: 16 }).toBuffer();
  const webp = await sharp(grays).webp({ lossless: true }).toBuffer();
  return new Response(new Uint8Array(webp), {
    headers: { "Content-Type": "image/webp", "Cache-Control": CACHE },
  });
}
