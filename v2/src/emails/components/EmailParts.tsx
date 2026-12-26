/**
 * The parts every email's body is made of, under its EmailHero: a paragraph, the one main button, a second plain link,
 * the facts of one thing, and the one next step. Type is 16px, small print 14px, and a link or button on its own line
 * is at least 44px tall.
 */
import { Link, Section, Text } from "react-email";
import type * as React from "react";

import { EmailButton } from "./EmailButton";
import { EmailKeepWhole } from "./EmailKeepWhole";
import { MONO_STACK, SANS_STACK } from "./QueueStamp";

const kept = (children: React.ReactNode) =>
  typeof children === "string" ? <EmailKeepWhole>{children}</EmailKeepWhole> : children;

/** A paragraph at reading size. */
export function Para({ children }: { children: React.ReactNode }) {
  return (
    <Text className="em-text-body" style={styles.para}>
      {kept(children)}
    </Text>
  );
}

/** A quieter line: when we read something, what happens if they ignore it. */
export function Small({ children }: { children: React.ReactNode }) {
  return (
    <Text className="em-text-secondary" style={styles.small}>
      {kept(children)}
    </Text>
  );
}

/** A heading for a second part of the email. */
export function PartTitle({ children }: { children: string }) {
  return (
    <Text className="em-text" style={styles.partTitle}>
      <EmailKeepWhole>{children}</EmailKeepWhole>
    </Text>
  );
}

/** The email's one main button, full width on a phone. */
export function MainButton({ href, children }: { href: string; children: string }) {
  return (
    <Section style={styles.button}>
      <EmailButton href={href}>
        <EmailKeepWhole>{children}</EmailKeepWhole>
      </EmailButton>
    </Section>
  );
}

/** A link on its own line, 44px tall. */
export function LineLink({ href, children }: { href: string; children: string }) {
  return (
    <Text style={styles.linkRow}>
      <Link href={href} className="em-link-strong" style={styles.link}>
        <EmailKeepWhole>{children}</EmailKeepWhole>
      </Link>
    </Text>
  );
}

/** What one thing is, a label over each value. `mono` is for a number people copy. */
export function Facts({ rows }: { rows: readonly { label: string; value: React.ReactNode; mono?: boolean }[] }) {
  return (
    <Section style={styles.facts}>
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0}>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.label}>
              <td className="em-divider" style={i === 0 ? styles.factFirst : styles.fact}>
                <span className="em-text-secondary" style={styles.factLabel}>
                  {r.label}
                </span>{" "}
                <span className="em-text" style={r.mono ? styles.factMono : styles.factValue}>
                  {kept(r.value)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

/** The one next step: what it is, why, and one button. An email carries at most one. */
export function NextStep({ title, body, href, button }: { title: string; body: string; href: string; button: string }) {
  return (
    <Section className="ns-box" style={styles.next}>
      <Text className="em-text" style={styles.nextTitle}>
        <EmailKeepWhole>{title}</EmailKeepWhole>
      </Text>
      <Text className="em-text-body" style={styles.nextBody}>
        <EmailKeepWhole>{body}</EmailKeepWhole>
      </Text>
      <EmailButton href={href} variant="outline">
        <EmailKeepWhole>{button}</EmailKeepWhole>
      </EmailButton>
    </Section>
  );
}

const styles = {
  para: { fontFamily: SANS_STACK, color: "#2A2A2A", fontSize: "16px", lineHeight: "25px", margin: "0 0 16px 0" },
  small: { fontFamily: SANS_STACK, color: "#5A5A5A", fontSize: "14px", lineHeight: "21px", margin: "0 0 12px 0" },
  partTitle: { fontFamily: SANS_STACK, color: "#000001", fontSize: "18px", fontWeight: 700 as const, lineHeight: "24px", margin: "0 0 8px 0" },
  button: { margin: "4px 0 20px 0" },
  linkRow: { margin: 0 },
  link: {
    fontFamily: SANS_STACK,
    color: "#000001",
    fontSize: "16px",
    fontWeight: 600 as const,
    lineHeight: "22px",
    textDecorationLine: "underline" as const,
    display: "inline-block",
    padding: "11px 0",
  },
  facts: { margin: "0 0 20px 0" },
  factFirst: { padding: "0 0 10px 0" },
  fact: { padding: "10px 0", borderTop: "1px solid #D9D9D9" },
  factLabel: { display: "block", fontFamily: SANS_STACK, color: "#5A5A5A", fontSize: "14px", lineHeight: "20px" },
  factValue: { display: "block", fontFamily: SANS_STACK, color: "#000001", fontSize: "18px", fontWeight: 700 as const, lineHeight: "25px" },
  factMono: { display: "block", fontFamily: MONO_STACK, color: "#000001", fontSize: "18px", fontWeight: 700 as const, lineHeight: "25px" },
  next: { backgroundColor: "#F1F1F3", border: "2px solid #000001", padding: "18px", margin: "8px 0 24px 0" },
  nextTitle: { fontFamily: SANS_STACK, color: "#000001", fontSize: "18px", fontWeight: 700 as const, lineHeight: "24px", margin: "0 0 4px 0" },
  nextBody: { fontFamily: SANS_STACK, color: "#2A2A2A", fontSize: "16px", lineHeight: "24px", margin: "0 0 14px 0" },
} as const;
