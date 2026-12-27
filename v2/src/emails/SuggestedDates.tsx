/**
 * To a law firm: its client suggested a date that's missing from a case the firm shares with them
 * (convex/suggestedDates.ts). At most one a day for a shared case. Account mail: its way out is Settings, under
 * Notifications (the footer's link).
 */
import { Section, Text } from "react-email";

import { SITE_URL } from "../../convex/lib/links";
import { EmailButton, EmailLayout } from "./components";
import { EmailKeepWhole } from "./components/EmailKeepWhole";
import { ctaSectionStyle } from "./components/emailStyles";
import { SANS_STACK } from "./components/QueueStamp";

export interface SuggestedDatesProps {
  /** The case, as its own account names it. */
  caseName: string;
  dates: { label: string; day: string }[];
  caseUrl: string;
}

export const suggestedDatesSubject = (caseName: string, count: number): string =>
  `${count === 1 ? "A date" : `${count} dates`} your client suggested for ${caseName}`;

export function SuggestedDates({ caseName, dates, caseUrl }: SuggestedDatesProps) {
  const one = dates.length === 1;
  return (
    <EmailLayout previewText={suggestedDatesSubject(caseName, dates.length)}>
      <Text className="em-text" style={styles.heading}>
        <EmailKeepWhole>{one ? "Your client suggested a date" : `Your client suggested ${dates.length} dates`}</EmailKeepWhole>
      </Text>
      <Text className="em-text-body" style={styles.body}>
        <EmailKeepWhole>{`${one ? "It's" : "They're"} missing from ${caseName}. Nothing on the case changes unless you add ${one ? "it" : "them"}.`}</EmailKeepWhole>
      </Text>
      {dates.map((d) => (
        <Text key={d.label} className="em-text" style={styles.date}>
          <EmailKeepWhole>{`${d.label}: `}</EmailKeepWhole>
          <strong>{d.day}</strong>
        </Text>
      ))}
      <Section style={ctaSectionStyle}>
        <EmailButton href={caseUrl}>Open the case</EmailButton>
      </Section>
    </EmailLayout>
  );
}

const styles = {
  heading: { fontFamily: SANS_STACK, color: "#141414", fontSize: "24px", fontWeight: 700 as const, lineHeight: "30px", margin: "0 0 12px 0" },
  body: { fontFamily: SANS_STACK, color: "#3f3f46", fontSize: "16px", lineHeight: "24px", margin: "0 0 16px 0" },
  date: { fontFamily: SANS_STACK, color: "#141414", fontSize: "16px", lineHeight: "24px", margin: "0 0 8px 0" },
} as const;

/** Preview props for React Email dev server. */
SuggestedDates.PreviewProps = {
  caseName: "Globex Corporation",
  dates: [{ label: "I-485 interview", day: "March 3, 2027" }],
  caseUrl: `${SITE_URL}/cases/abc123`,
} satisfies SuggestedDatesProps;
