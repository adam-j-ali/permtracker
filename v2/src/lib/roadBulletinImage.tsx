/**
 * The bulletin's employment chart as a picture (lib/roadBulletin.ts), for the homepage road's bulletin stop.
 *
 * Drawn as State's page looks: black on white, the bulletin's title, State's heading and note word for word, and the
 * chart in thin grey rules, in grays only like the road's other documents. Twice the size it's shown at, so it stays
 * sharp on a phone's screen. Everything it prints comes from the sheet, so the alt text and the picture can't drift.
 */
import { ImageResponse } from "next/og";

import type { CardFont } from "@/lib/cardKit";
import { ROAD_BULLETIN_HEADING, ROAD_BULLETIN_LAYOUT, ROAD_BULLETIN_NOTE, type RoadBulletinSheet } from "@/lib/roadBulletin";

/** Drawn at twice the size it's laid out at (ROAD_BULLETIN_LAYOUT). */
const S = 2;
export const ROAD_BULLETIN_SIZE = { width: ROAD_BULLETIN_LAYOUT.width * S, height: ROAD_BULLETIN_LAYOUT.height * S };

const INK = "#1B1B1B";
const SOFT_INK = "#4A4A4A";
const RULE = "#9A9A9A";
const PAPER = "#FFFFFF";

/** Column widths at 1x: the row names take the room the 5th preference's long names need. With the chart's own
 * 1px border each side they fill the 546 inside the margins exactly. */
const WIDTHS = [152, 96, 78, 62, 66, 90];

const px = (n: number) => n * S;

export function renderRoadBulletin(sheet: RoadBulletinSheet, faces: CardFont[]) {
  const cell = (text: string, i: number, bold: boolean) => (
    <div
      key={i}
      style={{
        display: "flex",
        flexShrink: 0,
        // A heading sits at the foot of its cell, as State sets it; the cell itself fills the row, so every rule runs
        // the row's full height.
        alignItems: bold ? "flex-end" : "flex-start",
        width: px(WIDTHS[i] ?? 60),
        padding: `${px(5)}px ${px(6)}px`,
        borderLeft: i === 0 ? "none" : `${px(1)}px solid ${RULE}`,
        fontSize: px(12.5),
        fontWeight: bold ? 700 : 500,
        lineHeight: 1.3,
      }}
    >
      {text}
    </div>
  );
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: PAPER,
          color: INK,
          fontFamily: "Inter, sans-serif",
          padding: `${px(14)}px ${px(7)}px`,
        }}
      >
        <div style={{ display: "flex", flexShrink: 0, fontSize: px(19), fontWeight: 700, marginBottom: px(12) }}>{sheet.title}</div>
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            justifyContent: "center",
            fontSize: px(13.5),
            fontWeight: 700,
            textDecoration: "underline",
            marginBottom: px(9),
          }}
        >
          {ROAD_BULLETIN_HEADING}
        </div>
        <div style={{ display: "flex", flexShrink: 0, fontSize: px(13), fontWeight: 500, lineHeight: 1.45, color: SOFT_INK, marginBottom: px(12) }}>
          {ROAD_BULLETIN_NOTE}
        </div>
        <div style={{ display: "flex", flexShrink: 0, flexDirection: "column", border: `${px(1)}px solid ${RULE}` }}>
          <div style={{ display: "flex", flexShrink: 0, alignItems: "stretch" }}>
            {["Employment-based", ...sheet.columns].map((head, i) => cell(head, i, true))}
          </div>
          {sheet.rows.map((row) => (
            <div key={row.label} style={{ display: "flex", flexShrink: 0, borderTop: `${px(1)}px solid ${RULE}` }}>
              {[row.label, ...row.cells].map((text, i) => cell(text, i, false))}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...ROAD_BULLETIN_SIZE, fonts: faces },
  );
}
