/**
 * Where a case is on its road, drawn as one framed strip: the steps done, the one it's at or that comes next, and the
 * ones ahead. Each cell says its state in words too, so the colour is never the only sign. A plain table, so it draws
 * the same with pictures off and in Outlook.
 */
import { Section } from "react-email";

import { EmailKeepWhole } from "./EmailKeepWhole";
import { SANS_STACK } from "./QueueStamp";

export type StepState = "done" | "now" | "next" | "ahead";

export interface StripStep {
  name: string;
  state: StepState;
  /** What the cell says under the name, when it isn't the state's own word. */
  note?: string;
}

const WORD: Record<StepState, string> = { done: "Done", now: "Now", next: "Next", ahead: "Ahead" };

export function StepStrip({ steps }: { steps: readonly StripStep[] }) {
  return (
    <Section style={styles.wrap}>
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} className="ss-frame" style={styles.table}>
        <tbody>
          <tr>
            {steps.map((s, i) => (
              <td
                key={s.name}
                width={`${Math.floor(100 / steps.length)}%`}
                className={`ss-${s.state}`}
                style={{ ...styles.cell, ...FILL[s.state], ...(i > 0 ? styles.divided : {}) }}
              >
                <span style={styles.name}>
                  <EmailKeepWhole>{s.name}</EmailKeepWhole>
                </span> <span style={styles.state}>{s.note ?? WORD[s.state]}</span>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </Section>
  );
}

const FILL: Record<StepState, { backgroundColor: string; color: string }> = {
  done: { backgroundColor: "#2ECC40", color: "#000001" },
  now: { backgroundColor: "#F6C65B", color: "#000001" },
  next: { backgroundColor: "#fffffe", color: "#000001" },
  ahead: { backgroundColor: "#EDEDF0", color: "#55555D" },
};

const styles = {
  wrap: { margin: "0 0 20px 0" },
  table: { border: "2px solid #000001", borderCollapse: "collapse" as const, tableLayout: "fixed" as const },
  cell: { padding: "10px 4px", textAlign: "center" as const, verticalAlign: "top" as const, fontFamily: SANS_STACK },
  divided: { borderLeft: "2px solid #000001" },
  name: { display: "block", fontSize: "14px", fontWeight: 700 as const, lineHeight: "18px" },
  state: { display: "block", fontSize: "14px", lineHeight: "18px" },
} as const;
