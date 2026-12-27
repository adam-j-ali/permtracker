/**
 * A saved case the app closed because a deadline passed: which one, the deadline, why it ends the case, and that it can
 * be reopened.
 */
import { EmailLayout, Facts, MainButton, Para, Small, WhichCase } from "./components";
import { SITE_URL } from "../../convex/lib/links";
import { caseInSentence } from "../../convex/lib/caseLabel";
import { termNotes } from "../lib/emailTerms";

export interface AutoClosureProps {
  /** Beneficiary name */
  beneficiaryName: string;
  /** Company/employer name */
  companyName: string;
  /** The name its owner gave the case, when they gave one */
  roadName?: string;
  /** Type of deadline violation */
  violationType: string;
  /** Human-readable reason for closure */
  reason: string;
  /** When the case was closed */
  closedAt: string;
  /** URL to view the case */
  caseUrl: string;
  /** Case reference number */
  caseNumber?: string;
}

export function AutoClosure({
  beneficiaryName,
  companyName,
  roadName,
  violationType,
  reason,
  closedAt,
  caseUrl,
  caseNumber,
}: AutoClosureProps) {
  const who = caseInSentence({ beneficiaryIdentifier: beneficiaryName, employerName: companyName, roadName }, "your case");
  return (
    <EmailLayout
      previewText={`Case closed automatically: ${who}`}
      hero={{
        title: "We closed this case: a deadline passed",
        line: <WhichCase what={who === "your case" ? "Your case" : who} number={caseNumber} />,
        tint: "bad",
      }}
    >
      <Facts
        rows={[
          { label: "Deadline", value: violationType },
          { label: "Closed on", value: closedAt },
        ]}
      />
      <Para>{reason}</Para>
      <Para>If that’s a mistake, you can reopen the case from its details page.</Para>
      <MainButton href={caseUrl}>View case</MainButton>
      {termNotes([violationType, reason]).map((note) => (
        <Small key={note}>{note}</Small>
      ))}
    </EmailLayout>
  );
}

AutoClosure.PreviewProps = {
  beneficiaryName: "A. Rivera",
  companyName: "Globex Corporation",
  violationType: "PWD expiration missed",
  reason: "The prevailing wage determination expired before the ETA-9089 was filed, so the case can no longer move forward on this PWD.",
  closedAt: "June 27, 2026",
  caseUrl: `${SITE_URL}/cases/abc123`,
  caseNumber: "PT-1042",
} satisfies AutoClosureProps;
