/**
 * To a client: their law firm asked for something on a case it shares with them (convex/clientAsks.ts). Never the words
 * the firm typed: we don't send a stranger's text out. At most one a day for a shared case. Account mail: its way out
 * is Settings, under Notifications (the footer's link).
 */
import { SITE_URL } from "../../convex/lib/links";
import { EmailLayout, Facts, MainButton, Para } from "./components";

export interface ClientAskProps {
  /** The days of what's waiting, as printed, soonest first. */
  days: string[];
  caseUrl: string;
}

export const CLIENT_ASK_SUBJECT = "Your law firm asked you for something on your case";

export function ClientAsk({ days, caseUrl }: ClientAskProps) {
  const one = days.length === 1;
  return (
    <EmailLayout previewText={CLIENT_ASK_SUBJECT} hero={{ title: "Your law firm asked you for something", line: "On your case", tint: "blue" }}>
      <Facts rows={days.map((day, i) => ({ label: one ? "By" : `${i + 1}. By`, value: day }))} />
      <Para>Open the case to see what it is, and tick it when it&apos;s done.</Para>
      <MainButton href={caseUrl}>Open the case</MainButton>
    </EmailLayout>
  );
}

/** Preview props for React Email dev server. */
ClientAsk.PreviewProps = {
  days: ["March 3, 2027"],
  caseUrl: `${SITE_URL}/cases/shared/abc123`,
} satisfies ClientAskProps;
