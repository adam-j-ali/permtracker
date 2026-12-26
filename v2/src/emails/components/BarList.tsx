/**
 * Counts as bars, each named on its own bar with its number, so no colour has to be matched to a legend. Plain tables:
 * the bars draw with pictures off.
 */
import { Section, Text } from "react-email";

import { SANS_STACK } from "./QueueStamp";

export interface BarRow {
  /** The words over the bar, its number included: "71 approved". */
  label: string;
  /** The bar's length, 0 to 100. Anything above zero draws at least 2, so a small count is still a mark. */
  share: number;
  fill: string;
}

/** The status colours a bar can take, the same as the strips' (`STATUS_BLOCK`), with waiting in its lighter yellow, and blue for a plain count. */
export const BAR_FILL = { good: "#2ECC40", bad: "#E05A44", hold: "#E8A33D", waiting: "#F6C65B", withdrawn: "#C3AEEB", count: "#2563EB" } as const;

export function BarList({ title, rows }: { title?: string; rows: readonly BarRow[] }) {
  return (
    <Section style={styles.wrap}>
      {title ? (
        <Text className="em-text" style={styles.title}>
          {title}
        </Text>
      ) : null}
      {rows.map((r) => {
        const w = r.share <= 0 ? 0 : Math.min(100, Math.max(2, Math.round(r.share)));
        return (
          <Section key={r.label} style={styles.row}>
            <Text className="em-text-body" style={styles.label}>
              {r.label}
            </Text>
            <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0}>
              <tbody>
                <tr>
                  {w > 0 ? (
                    <td width={`${w}%`} style={{ ...styles.bar, backgroundColor: r.fill }}>
                      &nbsp;
                    </td>
                  ) : null}
                  {w < 100 ? (
                    <td width={`${100 - w}%`} className="bl-track" style={{ ...styles.bar, ...styles.track }}>
                      &nbsp;
                    </td>
                  ) : null}
                </tr>
              </tbody>
            </table>
          </Section>
        );
      })}
    </Section>
  );
}

const styles = {
  wrap: { margin: "0 0 20px 0" },
  title: { fontFamily: SANS_STACK, color: "#000001", fontSize: "16px", fontWeight: 700 as const, lineHeight: "22px", margin: "0 0 8px 0" },
  row: { margin: "0 0 10px 0" },
  label: { fontFamily: SANS_STACK, color: "#2A2A2A", fontSize: "16px", lineHeight: "22px", margin: "0 0 4px 0" },
  bar: { height: "12px", fontSize: "1px", lineHeight: "12px" },
  track: { backgroundColor: "#EDEDF0" },
} as const;
