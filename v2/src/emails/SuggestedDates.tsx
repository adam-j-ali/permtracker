/**
 * To a law firm: its client suggested a date that's missing from a case the firm shares with them
 * (convex/suggestedDates.ts). At most one a day for a shared case. Account mail: its way out is Settings, under
 * Notifications (the footer's link).
 */
import { SITE_URL } from "../../convex/lib/links";
import { EmailLayout, Facts, MainButton, Para } from "./components";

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
    <EmailLayout
      previewText={suggestedDatesSubject(caseName, dates.length)}
      hero={{ title: one ? "Your client suggested a date" : `Your client suggested ${dates.length} dates`, line: caseName, tint: "blue" }}
    >
      <Facts rows={dates.map((d) => ({ label: d.label, value: d.day }))} />
      <Para>{`${one ? "It's" : "They're"} missing from the case. Nothing on it changes unless you add ${one ? "it" : "them"}.`}</Para>
      <MainButton href={caseUrl}>Open the case</MainButton>
    </EmailLayout>
  );
}

/** Preview props for React Email dev server. */
SuggestedDates.PreviewProps = {
  caseName: "Globex Corporation",
  dates: [{ label: "I-485 interview", day: "March 3, 2027" }],
  caseUrl: `${SITE_URL}/cases/abc123`,
} satisfies SuggestedDatesProps;
