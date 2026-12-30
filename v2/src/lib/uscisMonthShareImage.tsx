/**
 * A form's receipt month drawn two ways, 1200 by 630, from one layout (lib/uscisMonthShare.ts builds both inputs):
 *
 *   - the link's social card (a JPEG, cached by link previews for weeks): the form and month, the bar's shape and the
 *     parts' words, with no figure and no date, as every card on the site;
 *   - the dated picture someone copies or saves (a PNG, which a clipboard takes): the same, with each part's share,
 *     its count for a month counted in full, the day the sample is from, and the page's full address.
 *
 * The house look from lib/cardKit.tsx: paper and ink, the site's faces, the black footer with the wordmark, and one
 * object with the hard offset, the bar. Its fills are the page's own (SampleMonthProgress), and still open is the
 * bar's empty part, as on the page.
 */
import { ImageResponse } from "next/og";

import {
  asJpeg,
  CARD,
  CARD_COLOR,
  CARD_FOOT,
  CARD_MARGIN,
  CardFooter,
  HEADING_FACE,
  loadCardFonts,
  TEXT_FACE,
  Words,
  type CardFont,
} from "@/lib/cardKit";
import { formatInt } from "@/lib/format";
import { FORM_PAGES } from "@/lib/uscisForms";
import { formMonthTitle, PREMIUM_SHORT, type FormMonthCard, type FormMonthShare } from "@/lib/uscisMonthShare";
import { PROGRESS_PART_WORD, PROGRESS_PARTS, type ProgressPart } from "@/lib/uscisSample";

export const FORM_MONTH_SIZE = CARD;

/** The page's bar fills as the light theme paints them (`--data-good-ink`, `--data-bad-ink`, `--data-purple-ink`). */
const FILL: Record<ProgressPart, string> = {
  approved: "#1A7A25",
  closed: "#B3271A",
  withdrawn: "#6D28D9",
  open: CARD_COLOR.white,
};

const COLUMN = CARD.width - 2 * CARD_MARGIN;
const INK_EDGE = `3px solid ${CARD_COLOR.ink}`;

/** The month's bar: each part's share of its width, decided first, the cases still open left empty. */
function Bar({ fractions, height }: { fractions: Partial<Record<ProgressPart, number>>; height: number }) {
  const parts = PROGRESS_PARTS.filter((k) => (fractions[k] ?? 0) > 0);
  return (
    <div
      style={{
        display: "flex",
        width: COLUMN - 8,
        height,
        border: INK_EDGE,
        boxShadow: `8px 8px 0 ${CARD_COLOR.ink}`,
        backgroundColor: CARD_COLOR.white,
      }}
    >
      {parts.map((k, i) => (
        <div
          key={k}
          style={{
            display: "flex",
            flexGrow: fractions[k] ?? 0,
            flexBasis: 0,
            // A part of a few cases still shows as a sliver; the legend names it.
            minWidth: 5,
            height: "100%",
            backgroundColor: FILL[k],
            borderRight: i < parts.length - 1 ? `2px solid ${CARD_COLOR.ink}` : "none",
          }}
        />
      ))}
    </div>
  );
}

function Swatch({ part, size }: { part: ProgressPart; size: number }) {
  return <div style={{ display: "flex", width: size, height: size, backgroundColor: FILL[part], border: `2px solid ${CARD_COLOR.ink}` }} />;
}

/** A share stands tall; "under 0.1%" and "over 99%" have to fit their column. */
function shareSize(share: string): number {
  return share.length <= 4 ? 68 : share.length <= 6 ? 56 : 40;
}

/** The card's layout, apart from rendering, so a test can read every word it holds. No figure can be passed in. */
export function formMonthCardElement(card: FormMonthCard) {
  const parts = PROGRESS_PARTS.filter((k) => (card.fractions[k] ?? 0) > 0);
  // A form whose months mix kinds says so even here, where its figures can't go (the form registry's sampleMix).
  const mixed = Boolean(FORM_PAGES.find((p) => p.form === card.form)?.sampleMix);
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", backgroundColor: CARD_COLOR.paper, color: CARD_COLOR.ink, fontFamily: TEXT_FACE }}>
      <div
        style={{
          position: "absolute",
          left: CARD_MARGIN,
          top: 0,
          width: COLUMN,
          height: CARD.height - CARD_FOOT,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
        }}
      >
        <Words text={formMonthTitle(card.form, card.month)} size={60} maxWidth={COLUMN} style={{ lineHeight: 1.04 }} />
        <div style={{ display: "flex", marginTop: 16, fontSize: 26, fontWeight: 500, color: CARD_COLOR.softInk }}>
          {mixed
            ? "Every category together, from our large sample of USCIS receipts"
            : "Where they stand, from our large sample of USCIS receipts"}
        </div>
        <div style={{ display: "flex", marginTop: 40 }}>
          <Bar fractions={card.fractions} height={76} />
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", marginTop: 30 }}>
          {parts.map((k) => (
            <div key={k} style={{ display: "flex", alignItems: "center", marginRight: 36, marginBottom: 6 }}>
              <Swatch part={k} size={24} />
              <div style={{ display: "flex", marginLeft: 12, fontSize: 26, fontWeight: 500 }}>{PROGRESS_PART_WORD[k]}</div>
            </div>
          ))}
        </div>
      </div>
      <CardFooter />
    </div>
  );
}

/** The link's social card: the form and month and the bar's shape, with no figure. */
export async function generateFormMonthCard(card: FormMonthCard): Promise<Response> {
  return asJpeg(new ImageResponse(formMonthCardElement(card), { ...CARD, fonts: await loadCardFonts() }));
}

/** The dated picture's layout: the card's, with each part's figures under the bar and the day it's from. */
export function formMonthPictureElement(share: FormMonthShare) {
  const fractions = Object.fromEntries(share.parts.map((p) => [p.key, p.fraction]));
  const mix = share.mix;
  // A line under the basis takes room, from a mixed form's note or an I-485 month's.
  const noted = Boolean(mix || share.kinds);
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", backgroundColor: CARD_COLOR.paper, color: CARD_COLOR.ink, fontFamily: TEXT_FACE }}>
      <div
        style={{
          position: "absolute",
          left: CARD_MARGIN,
          top: 0,
          width: COLUMN,
          height: CARD.height - CARD_FOOT,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
        }}
      >
        <Words text={share.title} size={noted ? 46 : 50} maxWidth={COLUMN} style={{ lineHeight: 1.06 }} />
        <div style={{ display: "flex", marginTop: noted ? 24 : 32 }}>
          <Bar fractions={fractions} height={noted ? 56 : 64} />
        </div>
        <div style={{ display: "flex", marginTop: noted ? 24 : 32 }}>
          {share.parts.map((p) => (
            <div key={p.key} style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, paddingRight: 16 }}>
              <div style={{ display: "flex", alignItems: "center" }}>
                <Swatch part={p.key} size={20} />
                <div style={{ display: "flex", marginLeft: 10, fontSize: 22, fontWeight: 700 }}>{p.word}</div>
              </div>
              {/* A fixed height, so a long share ("under 0.1%") sits on the same line as the rest. */}
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-end",
                  height: 70,
                  marginTop: 6,
                  fontFamily: HEADING_FACE,
                  fontSize: shareSize(p.share),
                  fontWeight: 700,
                  lineHeight: 1,
                  letterSpacing: "-0.03em",
                }}
              >
                {p.share}
              </div>
              {p.count !== null || (p.key === "approved" && share.range) ? (
                <div style={{ display: "flex", marginTop: 8, fontSize: 21, fontWeight: 500, color: CARD_COLOR.softInk }}>
                  {p.count !== null ? `${formatInt(p.count)} ${p.count === 1 ? "case" : "cases"}` : share.range}
                </div>
              ) : null}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", marginTop: noted ? 18 : 26, fontSize: noted ? 19 : 21, fontWeight: 500, color: CARD_COLOR.softInk }}>{share.basis}</div>
        {noted ? (
          // What the month mixes, on an ink rule so it reads as part of the figure, never as fine print.
          <div style={{ display: "flex", flexDirection: "column", marginTop: 12, paddingLeft: 14, borderLeft: `4px solid ${CARD_COLOR.ink}` }}>
            {share.kinds ? <div style={{ display: "flex", fontSize: 19, fontWeight: 700, lineHeight: 1.3 }}>{share.kinds}</div> : null}
            {mix ? <div style={{ display: "flex", fontSize: 19, fontWeight: 700, lineHeight: 1.3 }}>{mix.note}</div> : null}
            {mix?.premium ? <div style={{ display: "flex", marginTop: 4, fontSize: 19, fontWeight: 500, lineHeight: 1.3 }}>{PREMIUM_SHORT}</div> : null}
            {mix?.short ? <div style={{ display: "flex", marginTop: 4, fontSize: 19, fontWeight: 500, lineHeight: 1.3 }}>{mix.short}</div> : null}
          </div>
        ) : null}
      </div>
      <CardFooter address={share.address} />
    </div>
  );
}

/** The dated picture, as a PNG: the clipboard takes a PNG, and flat colour keeps it a few tens of kilobytes. */
export function renderFormMonthPicture(share: FormMonthShare, faces: CardFont[]): ImageResponse {
  return new ImageResponse(formMonthPictureElement(share), { ...CARD, fonts: faces });
}
