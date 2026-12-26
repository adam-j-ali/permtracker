/**
 * Up to four figures side by side, each over its own label: a week's counts, how many cutoffs moved. Widths are fixed,
 * so four of them never push a phone sideways. A coloured top edge says which way a figure went; the label says it too.
 */
import { Section } from "react-email";

import { SANS_STACK } from "./QueueStamp";

export interface FigureTile {
  value: string;
  label: string;
  edge?: string;
}

export function FigureTiles({ tiles }: { tiles: readonly FigureTile[] }) {
  return (
    <Section style={styles.wrap}>
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} style={styles.table}>
        <tbody>
          <tr>
            {tiles.map((t) => (
              <td
                key={t.label}
                width={`${Math.floor(100 / tiles.length)}%`}
                className={t.edge ? "ft-cell ft-edged" : "ft-cell"}
                style={t.edge ? { ...styles.cell, borderTop: `6px solid ${t.edge}` } : styles.cell}
              >
                <span className="em-text" style={styles.value}>
                  {t.value}
                </span>{" "}
                <span className="em-text-secondary" style={styles.label}>
                  {t.label}
                </span>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </Section>
  );
}

const styles = {
  wrap: { margin: "0 0 16px 0" },
  table: { borderCollapse: "collapse" as const, tableLayout: "fixed" as const },
  cell: { border: "1px solid #B9B9C0", padding: "10px 4px", textAlign: "center" as const, verticalAlign: "top" as const, fontFamily: SANS_STACK },
  value: { display: "block", color: "#000001", fontSize: "24px", fontWeight: 700 as const, lineHeight: "30px" },
  label: { display: "block", color: "#5A5A5A", fontSize: "14px", lineHeight: "18px" },
} as const;
