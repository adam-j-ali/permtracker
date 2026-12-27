/**
 * A status before and after, in one framed strip: what it was on plain paper, what it is now on that status's own
 * colour (the site's one colour code, `caseStatusTint`). The words carry the change; the colour only repeats it.
 *
 * The `cs-block-*` classes hold each fill in dark mode with ink on it (EmailLayout).
 */
import { Section } from "react-email";

import type { CaseStatusTint } from "../../lib/statusTone";
import { SANS_STACK } from "./fonts";

export interface StatusRailProps {
  /** What it was, already display-cased. A new case has none, and the strip starts at "Now". */
  fromStatus?: string;
  /** What it is now, already display-cased. */
  toStatus: string;
  /** Where the new status stands, from the site's one status rule. Drives the fill. */
  tint: CaseStatusTint;
  /** The label over the old one. */
  wasLabel?: string;
  /** The label over the new one. "Now" unless the caller says otherwise ("Starting stage"). */
  nowLabel?: string;
}

/** Each tint's block: its class (the dark-mode sheet names it) and a fill ink reads on. */
export const STATUS_BLOCK: Record<CaseStatusTint, { name: string; fill: string }> = {
  good: { name: "live", fill: "#2ECC40" },
  wait: { name: "wait", fill: "#F6C65B" },
  aside: { name: "aside", fill: "#E8A33D" },
  bad: { name: "bad", fill: "#E05A44" },
  withdrawn: { name: "withdrawn", fill: "#C3AEEB" },
  flat: { name: "closed", fill: "#FAFAFA" },
};

export function StatusRail({ fromStatus, toStatus, tint, wasLabel = "Was", nowLabel = "Now" }: StatusRailProps) {
  const block = STATUS_BLOCK[tint];
  return (
    <Section style={styles.wrap}>
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} className="ss-frame hard-ink" style={styles.table}>
        <tbody>
          <tr>
            {fromStatus ? (
              <td width="42%" className="cs-was" style={styles.was}>
                <span style={styles.label}>{wasLabel}</span> <span style={styles.wasValue}>{fromStatus}</span>
              </td>
            ) : null}
            <td className={`cs-block-${block.name}`} style={{ ...styles.now, ...(fromStatus ? styles.divided : {}), backgroundColor: block.fill }}>
              <span style={styles.label}>{nowLabel}</span> <span className="cs-block-value" style={styles.nowValue}>{toStatus}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </Section>
  );
}

const styles = {
  wrap: { margin: "0 0 24px 0" },
  table: { border: "2px solid #000001", borderCollapse: "collapse" as const, boxShadow: "4px 4px 0 #000001" },
  was: { backgroundColor: "#fffffe", color: "#3A3A3A", padding: "12px 14px", verticalAlign: "top" as const, fontFamily: SANS_STACK },
  now: { color: "#000001", padding: "12px 14px", verticalAlign: "top" as const, fontFamily: SANS_STACK },
  divided: { borderLeft: "2px solid #000001" },
  label: { display: "block", fontSize: "14px", lineHeight: "20px" },
  wasValue: { display: "block", fontSize: "16px", lineHeight: "22px" },
  nowValue: { display: "block", fontSize: "18px", fontWeight: 700 as const, lineHeight: "24px" },
} as const;
