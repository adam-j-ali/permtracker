/**
 * StatusRail: the one thing a status-change email exists to say.
 *
 * ## Why this is not QueueStamp
 *
 * `QueueStamp` is the "one figure" idiom and its own docstring says one per
 * email, never two. A transition is not one figure, it is two states of which
 * only one still exists. Rendering it as two equal stamps would say they are
 * equally weighty, and they are not: the old status is context, the new one is
 * the news. Its prop is also literally named `month`, and a month is 14
 * characters where `DENIED - BALCA DISMISSED` is 24, so its `nowrap` pin would
 * have to come out anyway.
 *
 * ## The rail
 *
 * One ink rule down the left with two stops on it, old above and new below. A
 * status change IS a segment of a timeline, so the device encodes the content
 * rather than decorating it, and the reading order is the chronological order
 * with no arrow glyph needed. That matters in this medium: `→` is a font
 * dependency, and `StatusChange.tsx` ships one that renders as a box in clients
 * without it. A `border-left` on a table cell renders everywhere including
 * Outlook's Word engine.
 *
 * ## The status's own colour
 *
 * The new-status block is filled by the site's one status rule (`caseStatusTint`, src/lib/statusTone.ts): green for
 * certified or approved, yellow for waiting or asked for more, red for denied, purple for withdrawn, paper for
 * anything decided another way. The status's words are inside the block, so the colour is never the only signal.
 * Ink on every fill, and the fill stays in dark mode.
 *
 * @module
 */

import { Section, Text } from "react-email";
import type { CaseStatusTint } from "../../lib/statusTone";
import { SANS_STACK } from "./QueueStamp";

export interface StatusRailProps {
  /** The status the case has left, already display-cased. A new case has none, and the rail starts at "Now". */
  fromStatus?: string;
  /** The status the case is in now, already display-cased. */
  toStatus: string;
  /** Where the new status stands, from the site's one status rule. Drives the fill. */
  tint: CaseStatusTint;
  /** The label over the new status. "Now" unless the caller says otherwise ("Starting stage"). */
  nowLabel?: string;
}

/** Each tint's block: its class (the dark-mode sheet names it) and a fill ink reads on. */
const BLOCK: Record<CaseStatusTint, { name: string; fill: string }> = {
  good: { name: "live", fill: "#2ECC40" },
  wait: { name: "wait", fill: "#E8A33D" },
  aside: { name: "wait", fill: "#E8A33D" },
  bad: { name: "bad", fill: "#E05A44" },
  withdrawn: { name: "withdrawn", fill: "#C3AEEB" },
  flat: { name: "closed", fill: "#FAFAFA" },
};

export function StatusRail({ fromStatus, toStatus, tint, nowLabel = "Now" }: StatusRailProps) {
  const block = BLOCK[tint];
  return (
    <Section style={styles.wrap}>
      <table
        role="presentation"
        width="100%"
        cellPadding={0}
        cellSpacing={0}
        border={0}
      >
        <tbody>
          <tr>
            <td className="cs-rail" style={styles.rail}>
              {fromStatus ? (
                <>
                  <Text className="em-text-secondary" style={styles.eyebrow}>
                    Was
                  </Text>
                  <Text className="em-text-secondary" style={styles.was}>
                    {fromStatus}
                  </Text>
                </>
              ) : null}

              <Text className="em-text-secondary" style={fromStatus ? styles.eyebrowNow : styles.eyebrow}>
                {nowLabel}
              </Text>
              <table
                role="presentation"
                cellPadding={0}
                cellSpacing={0}
                border={0}
                style={styles.blockTable}
              >
                <tbody>
                  <tr>
                    <td
                      className={`cs-block-${block.name}`}
                      style={{ ...styles.block, backgroundColor: block.fill }}
                    >
                      <div className="cs-block-value" style={styles.blockValue}>
                        {toStatus}
                      </div>
                    </td>
                    {/*
                      Absorbs the remaining width so the block shrinks to its
                      own content instead of stretching into a highlight bar.
                      Same device as QueueStamp's spacer, and for the same
                      reason: a stamp is an object with edges.
                    */}
                    <td className="cs-spacer" style={styles.spacer}>&nbsp;</td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
        </tbody>
      </table>
    </Section>
  );
}

const styles = {
  wrap: {
    marginBottom: "32px",
  },
  rail: {
    borderLeft: "3px solid #000001",
    paddingLeft: "20px",
  },
  eyebrow: {
    fontFamily: SANS_STACK,
    color: "#5A5A5A",
    fontSize: "14px",
    fontWeight: 700 as const,
    lineHeight: "16px",
    margin: "0 0 6px 0",
  },
  eyebrowNow: {
    fontFamily: SANS_STACK,
    color: "#5A5A5A",
    fontSize: "14px",
    fontWeight: 700 as const,
    lineHeight: "16px",
    // The gap between the two stops. Wide enough to read as two moments on one
    // line rather than a two-line label.
    margin: "26px 0 8px 0",
  },
  was: {
    fontFamily: SANS_STACK,
    // 6.90:1 on the card. Quieter than the block, still comfortably over the
    // body floor, because a status nobody can read is not context.
    color: "#5A5A5A",
    fontSize: "17px",
    fontWeight: 400 as const,
    lineHeight: "24px",
    margin: "0",
  },
  blockTable: {
    borderCollapse: "separate" as const,
  },
  // A solid fill with a 2px ink edge and the site's 4px offset: the one solid block in the email.
  block: {
    border: "2px solid #000001",
    boxShadow: "4px 4px 0 #000001",
    padding: "18px 24px",
  },
  blockValue: {
    fontFamily: SANS_STACK,
    color: "#000001",
    fontSize: "24px",
    fontWeight: 700 as const,
    lineHeight: "30px",
    /*
     * Pinned to one line at desktop, released below 600px by EmailLayout.
     *
     * The sibling spacer at `width: 100%` squeezes this cell to its MIN-content
     * width, which is the longest single WORD. Without the pin that broke "RFI
     * ISSUED" across two lines at full desktop width, on a block with room for
     * three times the text: the block was sized by the wrong thing entirely,
     * not by a shortage of space.
     *
     * Safe here because every status fits. Measured in the worst-case fallback
     * mono (Courier New, a flat 0.6em advance), the widest string in the corpus
     * is "DENIED - BALCA DISMISSED" at 24 characters: 24 x 0.6 x 26 = 374px
     * plus 48px of padding = 422px inside the 465px the rail leaves at a 600px
     * card. The release below 600px is what handles a genuinely narrow card,
     * where the same string does NOT fit and must be allowed to break rather
     * than push the card into horizontal overflow.
     */
    whiteSpace: "nowrap" as const,
    margin: "0",
  },
  spacer: {
    width: "100%",
    paddingLeft: "10px",
    fontSize: "1px",
    lineHeight: "1px",
  },
} as const;
