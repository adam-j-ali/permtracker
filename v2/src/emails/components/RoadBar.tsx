/**
 * How far along a road is, as one bar cut into its steps: green done, yellow now, grey ahead. The line under it says
 * the same in words, so nothing rests on the colour. A road has five to eight steps, too many to name in cells on a
 * phone; an alert's strip of three or four names them (./StepStrip.tsx).
 */
import { Section, Text } from "react-email";

import type { DigestRoadTrack } from "../../../convex/lib/digestHelpers";
import { EmailKeepWhole } from "./EmailKeepWhole";
import { SANS_STACK } from "./QueueStamp";

const FILL = { done: "#2ECC40", now: "#F6C65B", ahead: "#EDEDF0" } as const;

export function RoadBar({ states, next }: DigestRoadTrack) {
  const at = states.lastIndexOf("now") + 1;
  return (
    <Section style={styles.wrap}>
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} className="ss-frame" style={styles.table}>
        <tbody>
          <tr>
            {states.map((s, i) => (
              <td key={i} height={16} className={`ss-${s} ss-cut`} style={{ ...styles.cell, backgroundColor: FILL[s], ...(i > 0 ? styles.divided : {}) }}>
                &nbsp;
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      <Text className="em-text-secondary" style={styles.words}>
        <EmailKeepWhole>{`Step ${at} of ${states.length}.${next ? ` Next: ${next}.` : ""}`}</EmailKeepWhole>
      </Text>
    </Section>
  );
}

const styles = {
  wrap: { margin: "0 0 12px 0" },
  table: { border: "2px solid #000001", borderCollapse: "collapse" as const, tableLayout: "fixed" as const },
  cell: { height: "16px", padding: 0, fontSize: "1px", lineHeight: "16px" },
  divided: { borderLeft: "2px solid #000001" },
  words: { fontFamily: SANS_STACK, color: "#5A5A5A", fontSize: "14px", lineHeight: "21px", margin: "6px 0 0 0" },
} as const;
