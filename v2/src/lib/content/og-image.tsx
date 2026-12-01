/**
 * The card an article shows when it's shared, 1200x630, as a JPEG.
 *
 * Picture first (owner: share cards "not text heavy ... more visuals esp pics"): the article's own header fills
 * the card, the title sits on an ink band under it, and the wordmark is small in the band's corner.
 *   - A photograph is cut to the card around its middle (or the article's `imagePosition`). One whose licence asks
 *     for credit (any CC BY licence) carries its credit line, marked cropped; a public-domain photo carries none.
 *   - A header shown whole on its own ground (a form, a document page, an app screen: whole-heroes.json) stays
 *     whole, trimmed to the picture and scaled to fit, never cut. A sample firm's app screen says it's a sample.
 *   - A screenshot of one of our own pages is never on a card: it holds the figures of the day it was taken, and a
 *     card holds no live figure (the page cards mask theirs, `"mask": "figures"`). The card draws the page instead,
 *     the house window with its figures as grey bars.
 * An article without a header, or one whose file can't be read, keeps the plain title card it always had.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";

import { asJpeg, CARD, CARD_COLOR, cardText, loadCardFonts, TEXT_FACE, Wordmark, Words } from "@/lib/cardKit";
import { heroCrops } from "./heroCrops";
import type { ContentType, PostMeta } from "./types";
import { CONTENT_TYPE_CONFIG } from "./types";
import { isWholeHero } from "./wholeHeroes";

export const OG_SIZE = CARD;

/**
 * How a header reaches the card. `photo`: cut to fill. `whole`: kept whole on its ground. `page`: a screenshot of
 * our own page, drawn instead of shown.
 */
export type CardPictureKind = "photo" | "whole" | "page";

/** The header as the card draws it. */
export interface CardPicture {
  kind: CardPictureKind;
  /** A JPEG data URL; empty for a drawn page. */
  src: string;
  /** The picture's own ground, so a whole header sits on it with no seam. */
  ground: string;
  /** CSS object-position for a photograph's cut. */
  position: string;
}

/**
 * A screenshot of one of our own pages, by its credit. Every capture in scripts/article-heroes.json is credited
 * this way, and nothing else is (og-image.ssr.test.tsx reads both).
 */
export function isOwnPageCapture(credit: string | undefined): boolean {
  return Boolean(credit?.startsWith("Screenshot of permtracker.app"));
}

/**
 * Headers that aren't screenshots of our pages yet still print figures that move: a sample firm's screen whose
 * job-code list shows DOL's live shares. Each is drawn like a page capture. A new header like it joins this list.
 */
export const HEADERS_WITH_LIVE_FIGURES: ReadonlySet<string> = new Set([
  "/images/content/heroes/changelog/where-dol-is-and-job-codes.webp",
]);

/** Which way a header reaches the card, from its path and its credit. */
export function cardPictureKind(meta: Pick<PostMeta, "image" | "imageCredit">): CardPictureKind {
  if (isOwnPageCapture(meta.imageCredit)) return "page";
  if (meta.image && HEADERS_WITH_LIVE_FIGURES.has(meta.image)) return "page";
  return isWholeHero(meta.image) ? "whole" : "photo";
}

/**
 * The line a card carries under its title, or null. A CC BY licence (BY, BY-SA, any version) asks for the author's
 * credit and a note of any change, and a photograph's card cuts it. A sample firm's screen says it's a sample, so
 * it's never read as a real firm's cases. Public domain, CC0, a US government work and our own pages ask for
 * nothing, so they carry nothing, and a drawn page isn't the header at all, so it carries no header's credit.
 */
export function cardCredit(credit: string | undefined, kind: CardPictureKind): string | null {
  if (!credit || kind === "page") return null;
  if (/\bCC BY\b/.test(credit)) {
    if (kind !== "photo") return cardText(credit);
    // ShareAlike: the card is an adaptation (cropped, with a title band), offered under the photo's own licence. Said
    // without naming it again: the card faces break a line at a hyphen, and "CC BY-" left at a line's end misreads.
    return /\bCC BY-SA\b/.test(credit) ? `${cardText(credit)}, cropped; this card under the same licence` : `${cardText(credit)}, cropped`;
  }
  if (/\bsample\b/i.test(credit)) return cardText(credit);
  return null;
}

/** The title's size: one or two lines for most, three for the longest, always clear of the picture. */
function titleSize(title: string): number {
  const n = title.length;
  return n <= 32 ? 60 : n <= 56 ? 52 : n <= 72 ? 46 : 42;
}

/** The header file behind an article's `image`, read and made ready for the card; null if there isn't one. */
export async function loadCardPicture(meta: Pick<PostMeta, "image" | "imageCredit" | "imagePosition">): Promise<CardPicture | null> {
  // Only an article header (/images/content/heroes/<type>/<slug>.webp) is read: heroCrops matches nothing else.
  if (!meta.image || !heroCrops(meta.image)) return null;
  const kind = cardPictureKind(meta);
  const position = meta.imagePosition ?? "center";
  if (kind === "page") return { kind, src: "", ground: CARD_COLOR.tint, position };
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- the path is an article header's, matched by heroCrops' pattern above, under public/
    const file = await readFile(join(process.cwd(), "public", meta.image));
    if (kind === "photo") {
      const jpeg = await sharp(file).resize({ width: CARD.width }).jpeg({ quality: 90 }).toBuffer();
      return { kind, src: `data:image/jpeg;base64,${jpeg.toString("base64")}`, ground: CARD_COLOR.ink, position };
    }
    // A whole header is its picture set on a plain ground: the ground is trimmed off, so the picture fills the
    // card's space, and the card's own box takes the ground's colour.
    const { data } = await sharp(file).extract({ left: 2, top: 2, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
    const [r, g, b] = [data[0] ?? 244, data[1] ?? 244, data[2] ?? 241];
    const jpeg = await sharp(file)
      .trim({ background: { r, g, b }, threshold: 12 })
      .resize({ width: CARD.width, height: CARD.height, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 90 })
      .toBuffer();
    return { kind, src: `data:image/jpeg;base64,${jpeg.toString("base64")}`, ground: `rgb(${r}, ${g}, ${b})`, position };
  } catch (e) {
    console.warn(`[cards] the header ${meta.image} is unreadable; the article keeps the title card`, e);
    return null;
  }
}

const EDGE = `3px solid ${CARD_COLOR.ink}`;
/** A masked figure's grey, as the page cards draw one (scripts/lib_card_mask.mjs). */
const MASK = "#D9D9D9";
/** Body lines: dark enough to read as text at a phone's preview size. */
const LINE = "#BDBDBD";

function Bar({ width, height, color, mt = 0 }: { width: string; height: number; color: string; mt?: number }) {
  return <div style={{ display: "flex", width, height, marginTop: mt, backgroundColor: color }} />;
}

/** The lookup box: the way in, with its lime button. */
function LookupBox({ mt, button }: { mt: number; button: number }) {
  return (
    <div style={{ display: "flex", height: 42, marginTop: mt, border: `2px solid ${CARD_COLOR.ink}`, backgroundColor: CARD_COLOR.white }}>
      <div style={{ display: "flex", flexGrow: 1 }} />
      <div style={{ display: "flex", width: button, backgroundColor: CARD_COLOR.lime, borderLeft: `2px solid ${CARD_COLOR.ink}` }} />
    </div>
  );
}

/** A page with the lookup first and three summary tiles under it. */
function LookupBody() {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <Bar width="82%" height={10} color={LINE} mt={14} />
      <Bar width="64%" height={10} color={LINE} mt={9} />
      <LookupBox mt={18} button={104} />
      <div style={{ display: "flex", marginTop: 18 }}>
        {[0, 1, 2].map((i) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, height: 70, marginLeft: i ? 12 : 0, padding: "12px 14px", backgroundColor: CARD_COLOR.tint }}>
            <Bar width="56%" height={9} color={LINE} />
            <Bar width="72%" height={22} color={MASK} mt={10} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Bar heights for the drawn chart, in shares of its height: a shape, never a reading. */
const CHART = [0.38, 0.52, 0.46, 0.64, 0.58, 0.72, 0.66, 0.84, 0.78, 0.92];

/** A page with a chart, its last bar lime for where things stand now. */
function ChartBody() {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <Bar width="74%" height={10} color={LINE} mt={14} />
      <div style={{ display: "flex", alignItems: "flex-end", height: 150, marginTop: 20, borderBottom: EDGE }}>
        {CHART.map((h, i) => (
          <div
            key={i}
            style={{
              display: "flex",
              flexGrow: 1,
              flexBasis: 0,
              height: Math.round(h * 146),
              marginLeft: i ? 10 : 0,
              backgroundColor: i === CHART.length - 1 ? CARD_COLOR.lime : LINE,
              border: i === CHART.length - 1 ? `2px solid ${CARD_COLOR.ink}` : "none",
              borderBottom: "none",
            }}
          />
        ))}
      </div>
    </div>
  );
}

/** A page with the search first and a short list under it, each row's figure a grey bar. */
function ListBody() {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <LookupBox mt={16} button={84} />
      <div style={{ display: "flex", flexDirection: "column", marginTop: 12 }}>
        {[58, 44, 66, 50].map((w, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: 33, borderBottom: i < 3 ? `2px solid ${CARD_COLOR.tint}` : "none" }}>
            <Bar width={`${w}%`} height={11} color={CARD_COLOR.softInk} />
            <Bar width="16%" height={18} color={MASK} />
          </div>
        ))}
      </div>
    </div>
  );
}

const PAGE_BODIES = [LookupBody, ChartBody, ListBody] as const;

/** Which of the drawn pages a title gets: steady for an article, varied across a feed of them. */
export function drawnPageShape(title: string): number {
  let h = 0;
  for (const ch of title) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return h % PAGE_BODIES.length;
}

/**
 * One of our pages, drawn: the house window (ink edge, lime offset, the title bar's three squares), a heading,
 * and a lookup with summary tiles, a chart, or a list, every figure a grey bar.
 */
function DrawnPage({ shape }: { shape: number }) {
  const Body = PAGE_BODIES[shape] ?? LookupBody;
  return (
    <div style={{ display: "flex", position: "relative", width: 652, height: 312 }}>
      <div style={{ position: "absolute", left: 12, top: 12, width: 640, height: 300, backgroundColor: CARD_COLOR.lime, border: EDGE }} />
      <div style={{ position: "absolute", left: 0, top: 0, width: 640, height: 300, display: "flex", flexDirection: "column", backgroundColor: CARD_COLOR.white, border: EDGE }}>
        <div style={{ display: "flex", alignItems: "center", height: 36, padding: "0 14px", backgroundColor: "#F5F5F5", borderBottom: EDGE }}>
          {[CARD_COLOR.white, CARD_COLOR.white, CARD_COLOR.lime].map((fill, i) => (
            <div key={i} style={{ display: "flex", width: 13, height: 13, marginRight: 7, backgroundColor: fill, border: `2px solid ${CARD_COLOR.ink}` }} />
          ))}
          <div style={{ display: "flex", marginLeft: 10, fontSize: 15, fontWeight: 500, color: "#5E5E5E" }}>permtracker.app</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", padding: "20px 26px" }}>
          <Bar width="48%" height={20} color={CARD_COLOR.softInk} />
          <Body />
        </div>
      </div>
    </div>
  );
}

/** The picture card's layout, apart from rendering, so a test can read what it holds. */
export function articleCardElement(meta: Pick<PostMeta, "title" | "imageCredit">, picture: CardPicture) {
  const size = titleSize(meta.title);
  const credit = cardCredit(meta.imageCredit, picture.kind);
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", backgroundColor: CARD_COLOR.ink, fontFamily: TEXT_FACE }}>
      <div
        style={{
          display: "flex",
          flexGrow: 1,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          padding: picture.kind === "whole" ? "28px 56px" : 0,
          backgroundColor: picture.ground,
        }}
      >
        {picture.kind === "page" ? (
          <DrawnPage shape={drawnPageShape(meta.title)} />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- Satori draws a plain img; next/image has no meaning here
          <img
            src={picture.src}
            alt=""
            width={CARD.width}
            height={CARD.height}
            style={{
              width: "100%",
              height: "100%",
              objectFit: picture.kind === "whole" ? "contain" : "cover",
              objectPosition: picture.kind === "whole" ? "center" : picture.position,
            }}
          />
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", padding: "24px 56px 22px", backgroundColor: CARD_COLOR.ink }}>
        <Words text={meta.title} size={size} maxWidth={CARD.width - 112} style={{ lineHeight: 1.08, color: CARD_COLOR.white }} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: 14 }}>
          <Wordmark size={24} />
          {credit ? (
            <div style={{ display: "flex", maxWidth: 780, marginLeft: 32, fontSize: 17, fontWeight: 500, lineHeight: 1.25, color: CARD_COLOR.onInk, textAlign: "right" }}>
              {credit}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** The card for an article: its own header and title, or the title card when there's no header to show. */
export async function generateArticleOG(meta: PostMeta, type: ContentType): Promise<Response> {
  const picture = await loadCardPicture(meta);
  if (!picture) return asJpeg(titleCard(meta, type));
  return asJpeg(new ImageResponse(articleCardElement(meta, picture), { ...CARD, fonts: await loadCardFonts() }));
}

const TYPE_COLORS: Record<ContentType, string> = {
  blog: "#0066FF",
  guides: "#059669",
  changelog: "#6B7280",
};

/** The plain title card, for an article with no header picture. */
function titleCard(meta: PostMeta, type: ContentType) {
  const typeLabel = CONTENT_TYPE_CONFIG[type].label.toUpperCase();
  const typeColor = TYPE_COLORS[type];
  const title =
    meta.title.length > 70 ? meta.title.slice(0, 67) + "..." : meta.title;

  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: "#fafaf9",
          fontFamily: "system-ui, sans-serif",
          position: "relative",
        }}
      >
        {/* Grid background */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundImage: `
              linear-gradient(to right, #e7e5e4 1px, transparent 1px),
              linear-gradient(to bottom, #e7e5e4 1px, transparent 1px)
            `,
            backgroundSize: "40px 40px",
            opacity: 0.5,
          }}
        />

        {/* Content area */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            padding: "60px 80px",
            flex: 1,
            position: "relative",
          }}
        >
          {/* Type badge */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              marginBottom: "24px",
            }}
          >
            <div
              style={{
                display: "flex",
                padding: "8px 20px",
                backgroundColor: typeColor,
                border: "3px solid #1c1917",
                fontSize: "16px",
                fontWeight: 700,
                color: "white",
                letterSpacing: "2px",
                textTransform: "",
              }}
            >
              {typeLabel}
            </div>
            {meta.readingTime && (
              <div
                style={{
                  display: "flex",
                  fontSize: "16px",
                  fontWeight: 500,
                  color: "#78716c",
                }}
              >
                {meta.readingTime}
              </div>
            )}
          </div>

          {/* Title */}
          <div
            style={{
              display: "flex",
              fontSize: "52px",
              fontWeight: 700,
              color: "#1c1917",
              lineHeight: 1.15,
              letterSpacing: "-1.5px",
              maxWidth: "900px",
            }}
          >
            {title}
          </div>

          {/* Green accent line */}
          <div
            style={{
              display: "flex",
              width: "120px",
              height: "6px",
              backgroundColor: "#84cc16",
              marginTop: "28px",
            }}
          />
        </div>

        {/* Bottom bar with branding */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 80px",
            height: "80px",
            borderTop: "3px solid #1c1917",
            backgroundColor: "white",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "14px",
            }}
          >
            {/* PT logo square */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "44px",
                height: "44px",
                backgroundColor: "#84cc16",
                border: "2px solid #1c1917",
              }}
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#1c1917"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
            <div
              style={{
                display: "flex",
                fontSize: "24px",
                fontWeight: 700,
                color: "#1c1917",
                letterSpacing: "-0.5px",
              }}
            >
              PERM Tracker
            </div>
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "18px",
              fontWeight: 500,
              color: "#78716c",
            }}
          >
            permtracker.app
          </div>
        </div>

        {/* Lime accent bar at very bottom */}
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            height: "8px",
            backgroundColor: "#84cc16",
          }}
        />
      </div>
    ),
    { ...OG_SIZE }
  );
}
