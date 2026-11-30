/**
 * The timeline picture as a PNG file, drawn in the person's browser from the layout (src/lib/timelinePictureLayout.ts).
 * Nothing is sent anywhere: the picture is made on a canvas in this tab, from what's already on the page.
 *
 * The fonts are the site's own TTF files (public/fonts, ASCII only, the social cards' files), loaded under names of
 * their own, so the canvas measures what the layout measured. A browser that can't load them still draws the picture
 * in its plain face.
 */
import type { PictureLayout } from "@/lib/timelinePictureLayout";
import type { PictureFont } from "@/lib/pictureFontMetrics";

const FAMILY: Record<PictureFont, { family: string; weight: string; fallback: string }> = {
  heading: { family: "PT Picture Heading", weight: "700", fallback: "'Space Grotesk', sans-serif" },
  body: { family: "PT Picture Body", weight: "500", fallback: "Inter, sans-serif" },
  bold: { family: "PT Picture Body", weight: "700", fallback: "Inter, sans-serif" },
};

const FILES: readonly [string, string, string][] = [
  ["PT Picture Heading", "/fonts/space-grotesk-700.ttf", "700"],
  ["PT Picture Body", "/fonts/inter-500.ttf", "500"],
  ["PT Picture Body", "/fonts/inter-700.ttf", "700"],
];

let fontsReady: Promise<void> | null = null;

/** Load the three faces once a page. A face that fails to load leaves the canvas its fallback. */
function loadFonts(): Promise<void> {
  fontsReady ??= Promise.all(
    FILES.map(async ([family, url, weight]) => {
      try {
        const face = new FontFace(family, `url(${url})`, { weight, style: "normal" });
        document.fonts.add(await face.load());
      } catch {
        // Drawn in the fallback face.
      }
    }),
  ).then(() => undefined);
  return fontsReady;
}

/** Draw a layout on a 2D context, at its own size. */
export function paintPicture(ctx: CanvasRenderingContext2D, layout: PictureLayout): void {
  for (const o of layout.ops) {
    if (o.op === "rect") {
      ctx.fillStyle = o.fill;
      ctx.fillRect(o.x, o.y, o.w, o.h);
      if (o.stroke && o.strokeWidth) {
        ctx.strokeStyle = o.stroke;
        ctx.lineWidth = o.strokeWidth;
        ctx.strokeRect(o.x, o.y, o.w, o.h);
      }
    } else if (o.op === "circle") {
      ctx.beginPath();
      ctx.arc(o.cx, o.cy, o.r, 0, Math.PI * 2);
      ctx.fillStyle = o.fill;
      ctx.fill();
      if (o.stroke && o.strokeWidth) {
        ctx.strokeStyle = o.stroke;
        ctx.lineWidth = o.strokeWidth;
        ctx.stroke();
      }
    } else {
      const f = FAMILY[o.font];
      ctx.font = `${f.weight} ${o.size}px "${f.family}", ${f.fallback}`;
      ctx.fillStyle = o.fill;
      ctx.textAlign = o.align === "right" ? "right" : "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(o.text, o.x, o.y);
    }
  }
}

/**
 * The picture as a PNG file named `name`, or null where the browser can't draw one (no canvas, no font loading, as in
 * a test's simulated page).
 */
export async function pictureFile(layout: PictureLayout, name: string): Promise<File | null> {
  if (typeof window === "undefined" || typeof FontFace === "undefined" || !document.fonts) return null;
  await loadFonts();
  const canvas = document.createElement("canvas");
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  paintPicture(ctx, layout);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  return blob ? new File([blob], name, { type: "image/png" }) : null;
}
