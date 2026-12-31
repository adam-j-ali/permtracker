/**
 * A form page's social card (/uscis-processing-times/i-140), 1200 by 630: the form's number and name, and the shape
 * of USCIS's quarterly medians as columns, the newest in lime. No figure and no date, as every card on the site: a
 * link preview is cached for weeks. A form USCIS gives no quarterly row has the words alone.
 */
import { ImageResponse } from "next/og";

import { asJpeg, CARD, CARD_COLOR, CARD_FOOT, CARD_MARGIN, CardFooter, loadCardFonts, TEXT_FACE, Words } from "@/lib/cardKit";
import { lineSeries, quarterSlots, type FormPage, type FormQuarterRow } from "@/lib/uscisForms";

const COLUMN = CARD.width - 2 * CARD_MARGIN;
/** As many quarters as the shape reads at. */
const QUARTERS = 16;
const PICTURE_HEIGHT = 190;

/** Each quarter's median as a share of the tallest one shown, oldest first; null where USCIS printed none. */
export function medianShape(page: FormPage, rows: readonly FormQuarterRow[]): (number | null)[] {
  const line = page.lines[0];
  if (!line || rows.length === 0) return [];
  const medians = lineSeries(rows, line, quarterSlots(rows))
    .slice(-QUARTERS)
    .map((p) => p.row?.medianMonths ?? null);
  const top = Math.max(0, ...medians.map((m) => m ?? 0));
  if (top === 0 || medians.filter((m) => m !== null).length < 2) return [];
  return medians.map((m) => (m === null ? null : m / top));
}

/** The card's layout, apart from rendering, so a test can read every word it holds. */
export function formCardElement(page: Pick<FormPage, "form" | "name" | "lines">, shape: readonly (number | null)[]) {
  // A form USCIS counts in parts says which part the columns are (the I-485's are the employment-based ones).
  const part = page.lines.length > 1 ? page.lines[0]?.label : null;
  const newest = shape.reduce<number>((at, v, i) => (v === null ? at : i), -1);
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
        <Words text={`${page.form} processing time`} size={84} maxWidth={COLUMN} style={{ lineHeight: 1.02 }} />
        <div style={{ display: "flex", marginTop: 18, maxWidth: COLUMN - 40, fontSize: page.name.length > 70 ? 24 : 30, fontWeight: 500, lineHeight: 1.3, color: CARD_COLOR.softInk }}>
          {page.name}
        </div>
        {shape.length ? (
          <div style={{ display: "flex", flexDirection: "column", marginTop: 34 }}>
            <div style={{ display: "flex", alignItems: "flex-end", width: COLUMN, height: PICTURE_HEIGHT, borderBottom: `4px solid ${CARD_COLOR.ink}` }}>
              {shape.map((v, i) => (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    flexGrow: 1,
                    flexBasis: 0,
                    marginRight: i < shape.length - 1 ? 12 : 0,
                    height: v === null ? 0 : Math.max(8, Math.round(v * (PICTURE_HEIGHT - 8))),
                    backgroundColor: i === newest ? CARD_COLOR.lime : CARD_COLOR.ink,
                    ...(i === newest ? { border: `3px solid ${CARD_COLOR.ink}`, borderBottomWidth: 0 } : {}),
                  }}
                />
              ))}
            </div>
            <div style={{ display: "flex", marginTop: 16, fontSize: 24, fontWeight: 500, color: CARD_COLOR.softInk }}>
              {`${part ? `${part}: ` : ""}USCIS's typical months to a decision, quarter by quarter`}
            </div>
          </div>
        ) : null}
      </div>
      <CardFooter />
    </div>
  );
}

export async function generateFormCard(page: FormPage, rows: readonly FormQuarterRow[]): Promise<Response> {
  return asJpeg(new ImageResponse(formCardElement(page, medianShape(page, rows)), { ...CARD, fonts: await loadCardFonts() }));
}
