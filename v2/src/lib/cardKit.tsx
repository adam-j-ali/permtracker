/**
 * The parts every drawn social card shares (next/og: Satori lays it out, sharp encodes it).
 *
 * The page cards in public/og/ are drawn once in Chrome (scripts/make-page-cards.mjs); the article and entity
 * cards are drawn per page on the server, so they come from here instead, in the same house look: paper and ink,
 * the site's own faces, the black footer with the wordmark, square corners and a hard offset.
 *
 * Every card leaves as a JPEG. A PNG of a photograph is near a megabyte, and WhatsApp drops an og:image over its
 * ceiling with no error (SOCIAL_CARD_MAX_BYTES, src/lib/socialCard.ts).
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { CSSProperties } from "react";
import sharp, { type Sharp } from "sharp";

import GLYPHS from "./cardGlyphs.json";
import { SOCIAL_CARD_CONTENT_TYPE, SOCIAL_CARD_SIZE } from "./socialCard";

export const CARD = SOCIAL_CARD_SIZE;

/** The site's light-theme tokens (src/app/globals.css), as a card paints them. */
export const CARD_COLOR = {
  paper: "#FAFAFA",
  ink: "#141414",
  softInk: "#3D3D3D",
  /** A tone step: notes, tiles (`--tint`). */
  tint: "#F0F0EE",
  lime: "#2ECC40",
  /** The case page's manila folder (`--folder`). */
  folder: "#F7EBD3",
  /** Text on the ink footer: the page cards' footer grey, 12.9:1 on ink. */
  onInk: "#D4D4D4",
  white: "#FFFFFF",
} as const;

/** The black footer's height, as on the page cards. */
export const CARD_FOOT = 96;
/** The side margin, as on the page cards. */
export const CARD_MARGIN = 64;

export const HEADING_FACE = "'Space Grotesk', Inter, sans-serif";
export const TEXT_FACE = "Inter, sans-serif";

export type CardFont = { name: string; data: ArrayBuffer; weight: 500 | 700; style: "normal" };

/**
 * The site's own faces, as ASCII-only TTF files in public/fonts (Satori reads TTF, not the woff2 next/font
 * serves; OFL licences beside them). Read once a process. A missing file draws in the renderer's plain face
 * rather than failing the picture, and says so in the log.
 */
let fonts: Promise<CardFont[]> | null = null;
export function loadCardFonts(): Promise<CardFont[]> {
  fonts ??= Promise.all(
    (
      [
        ["Space Grotesk", "space-grotesk-700.ttf", 700],
        ["Inter", "inter-500.ttf", 500],
        ["Inter", "inter-700.ttf", 700],
      ] as const
    ).map(async ([name, file, weight]): Promise<CardFont> => {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- the file names are the three fixed fonts listed above, all in public/fonts
      const buf = await readFile(join(process.cwd(), "public", "fonts", file));
      return { name, data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, weight, style: "normal" };
    }),
  ).catch((e: unknown) => {
    console.warn("[cards] the fonts are unreadable; drawing in the plain face", e);
    return [];
  });
  return fonts;
}

/**
 * Typographic characters and the plain forms the faces hold, by code point (the source stays ASCII: a typed
 * non-breaking hyphen fails programNames.test.ts). Curly quotes, the dashes, the non-breaking hyphen and space,
 * the ellipsis and the section sign.
 */
const TYPOGRAPHIC: ReadonlyArray<readonly [number, string]> = [
  [0x2018, "'"],
  [0x2019, "'"],
  [0x201c, '"'],
  [0x201d, '"'],
  [0x2013, "-"],
  [0x2014, "-"],
  [0x2011, "-"],
  [0x00a0, " "],
  [0x2026, "..."],
  [0x00a7, "Sec."],
];

/**
 * Text the card's faces can draw. They hold printable ASCII only, and a glyph none of them has would send the
 * renderer to fetch a font from the network mid-build, so accents fold to their letter ("Societe" for a name
 * printed with accents), typographic quotes and dashes to their plain forms, and anything else left over is dropped.
 */
export function cardText(s: string): string {
  let plain = s;
  for (const [code, to] of TYPOGRAPHIC) plain = plain.split(String.fromCharCode(code)).join(to);
  plain = plain.normalize("NFKD").replace(/\p{M}/gu, "");
  return plain.replace(/[^\x20-\x7E]/g, "").replace(/\s+/g, " ").trim();
}

/** A face whose printable ASCII (space to tilde) is held as outlines (cardGlyphs.json, scripts/card_glyphs.py). */
export type GlyphFace = keyof typeof GLYPHS;

/** The heading's tracking, as every card sets it. */
export const HEADING_TRACKING = -0.02;

/** The space between a heading's words, each its own box. */
const wordGap = (size: number) => Math.round(size * 0.26);

/** How far a text runs in a face at `size`, kerning aside. */
function textWidth(text: string, face: GlyphFace, size: number, tracking: number): number {
  const { advance, unitsPerEm } = GLYPHS[face];
  let units = 0;
  for (const ch of text) units += advance[ch.charCodeAt(0) - 32] ?? 0;
  return (units / unitsPerEm + tracking * text.length) * size;
}

/** Each word's box: its width, and the gap after it (every word's but the last). */
const wordBoxes = (words: string[], size: number) =>
  words.map((w, i) => textWidth(w, "heading", size, HEADING_TRACKING) + (i < words.length - 1 ? wordGap(size) : 0));

/** The line each box lands on in a box `width` wide, filled the way flex-wrap fills it: one that doesn't fit starts the next. */
function linesOf(boxes: number[], width: number): number[] {
  let line = 0;
  let x = 0;
  return boxes.map((b) => {
    if (x > 0 && x + b > width) {
      line += 1;
      x = b;
    } else x += b;
    return line;
  });
}

const lineCount = (boxes: number[], width: number) => (linesOf(boxes, width).at(-1) ?? 0) + 1;

/**
 * The narrowest box that keeps the words on as few lines as `maxWidth` allows, so a heading's lines come out even
 * ("Which companies sponsor / the most green cards?", never a last line of one word). A little slack covers the
 * kerning the table leaves out.
 */
export function balancedWidth(text: string, size: number, maxWidth: number): number {
  const words = cardText(text).split(" ").filter(Boolean);
  if (!words.length) return maxWidth;
  const boxes = wordBoxes(words, size);
  const lines = lineCount(boxes, maxWidth);
  if (lines === 1) return maxWidth;
  let lo = Math.ceil(Math.max(...boxes));
  let hi = maxWidth;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (lineCount(boxes, mid) <= lines) hi = mid;
    else lo = mid + 1;
  }
  return Math.min(maxWidth, Math.ceil(lo * 1.03) + 4);
}

/** A text placed on a card: where it starts, the line its letters stand on, and its look. */
export interface PlacedText {
  text: string;
  face: GlyphFace;
  size: number;
  tracking: number;
  color: string;
  x: number;
  baseline: number;
}

/** The line a face's letters stand on, in a line of text `lineHeight` times its size whose top is at `top`. */
export function baselineAt(face: GlyphFace, size: number, lineHeight: number, top: number): number {
  const { ascent, descent, unitsPerEm } = GLYPHS[face];
  return top + (size * (lineHeight + (ascent + descent) / unitsPerEm)) / 2;
}

/** A heading's words on the lines `Words` breaks them into, the first line's top at `top`. */
export function placedWords(
  text: string,
  { size, maxWidth, lineHeight, x, top }: { size: number; maxWidth: number; lineHeight: number; x: number; top: number },
): { words: PlacedText[]; lines: number } {
  const words = cardText(text).split(" ").filter(Boolean);
  const boxes = wordBoxes(words, size);
  const lines = linesOf(boxes, balancedWidth(text, size, maxWidth));
  let at = x;
  return {
    lines: (lines.at(-1) ?? 0) + 1,
    words: words.map((word, i) => {
      const line = lines[i]!;
      if (line !== lines[i - 1]) at = x;
      const placed = { text: word, face: "heading" as const, size, tracking: HEADING_TRACKING, color: CARD_COLOR.ink, x: at, baseline: baselineAt("heading", size, lineHeight, top + line * size * lineHeight) };
      at += boxes[i]!;
      return placed;
    }),
  };
}

/** Placed texts as one card-sized drawing, every letter an outline, so nothing has to look for a font. */
export function textSvg(texts: PlacedText[]): string {
  const drawn = texts.map(({ text, face, size, tracking, color, x, baseline }) => {
    const { advance, path, unitsPerEm } = GLYPHS[face];
    const scale = size / unitsPerEm;
    let at = 0;
    const letters = [...text].map((ch) => {
      const i = ch.charCodeAt(0) - 32;
      const letter = path[i] ? `<path transform="translate(${at.toFixed(1)} 0)" d="${path[i]}"/>` : "";
      at += (advance[i] ?? 0) + tracking * unitsPerEm;
      return letter;
    });
    return `<g fill="${color}" transform="translate(${x.toFixed(2)} ${baseline.toFixed(2)}) scale(${scale} ${-scale})">${letters.join("")}</g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD.width}" height="${CARD.height}">${drawn.join("")}</svg>`;
}

/**
 * A heading in the heading face that wraps only between words, its lines balanced. Each word is its own box, so a
 * program or form name ("H-1B", "I-140") never splits at its hyphen, which Satori's own line breaking would allow.
 */
export function Words({ text, size, maxWidth, style }: { text: string; size: number; maxWidth: number; style?: CSSProperties }) {
  const words = cardText(text).split(" ").filter(Boolean);
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        width: balancedWidth(text, size, maxWidth),
        fontFamily: HEADING_FACE,
        fontWeight: 700,
        fontSize: size,
        letterSpacing: `${HEADING_TRACKING}em`,
        ...style,
      }}
    >
      {words.map((w, i) => (
        <div key={i} style={{ display: "flex", marginRight: i < words.length - 1 ? wordGap(size) : 0 }}>
          {w}
        </div>
      ))}
    </div>
  );
}

/** The wordmark: "PERM" in lime and "Tracker" in white, on ink. */
export function Wordmark({ size }: { size: number }) {
  return (
    <div style={{ display: "flex", fontFamily: HEADING_FACE, fontWeight: 700, fontSize: size, letterSpacing: "-0.01em" }}>
      <div style={{ display: "flex", color: CARD_COLOR.lime }}>PERM</div>
      <div style={{ display: "flex", color: CARD_COLOR.white, marginLeft: size * 0.28 }}>Tracker</div>
    </div>
  );
}

/**
 * The page cards' black footer: the wordmark on the left, the address on the right. A picture that travels on its
 * own (a dated share picture) names its page's full address, so it still says where it came from when pasted alone.
 */
export function CardFooter({ address = "permtracker.app" }: { address?: string }) {
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        height: CARD_FOOT,
        backgroundColor: CARD_COLOR.ink,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: `0 ${CARD_MARGIN}px`,
      }}
    >
      <Wordmark size={30} />
      <div style={{ display: "flex", fontFamily: TEXT_FACE, fontWeight: 700, fontSize: 22, color: CARD_COLOR.onInk }}>{address}</div>
    </div>
  );
}

/** JPEG quality for a card: a photograph's card lands near 100 to 200 KB, a flat drawn one far under. */
const JPEG_QUALITY = 84;

/**
 * A finished picture as the JPEG a link preview is given, with the renderer's own caching header. Flattened onto paper
 * first: JPEG has no alpha, and a transparent pixel left as is decodes to black. `mozjpeg` takes ten times the
 * processor to save a sixth of the size: worth it on a photograph's card, not on a flat one.
 */
async function jpegCard(picture: Sharp, cache: string | null, mozjpeg: boolean): Promise<Response> {
  const jpeg = await picture.flatten({ background: CARD_COLOR.paper }).jpeg({ quality: JPEG_QUALITY, mozjpeg }).toBuffer();
  const headers = new Headers({ "Content-Type": SOCIAL_CARD_CONTENT_TYPE });
  if (cache) headers.set("Cache-Control", cache);
  return new Response(new Uint8Array(jpeg), { headers });
}

/** A rendered card (next/og's PNG) as a JPEG. */
export async function asJpeg(png: Response): Promise<Response> {
  return jpegCard(sharp(Buffer.from(await png.arrayBuffer())), png.headers.get("cache-control"), true);
}

/** A picture drawn once by next/og, and its caching header, for `printedCard` to print many texts on. */
export interface CardPicture {
  pixels: Buffer;
  cache: string | null;
}

/** next/og's drawing as plain pixels, kept by whoever prints on it. */
export async function cardPicture(png: Response): Promise<CardPicture> {
  const pixels = await sharp(Buffer.from(await png.arrayBuffer())).flatten({ background: CARD_COLOR.paper }).raw().toBuffer();
  return { pixels, cache: png.headers.get("cache-control") };
}

/**
 * Texts printed on a picture already drawn, as a JPEG. next/og lays out and draws a whole card on the thread that
 * answers visitors (0.5 s on the server a card, Dec 30 2026), and crawlers ask for each employer's card once, so a kept
 * copy helps nobody; this is sharp's work alone, off that thread.
 */
export async function printedCard({ pixels, cache }: CardPicture, texts: PlacedText[]): Promise<Response> {
  const picture = sharp(pixels, { raw: { width: CARD.width, height: CARD.height, channels: 3 } }).composite([{ input: Buffer.from(textSvg(texts)), top: 0, left: 0 }]);
  return jpegCard(picture, cache, false);
}
