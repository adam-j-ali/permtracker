/**
 * A saved case's own change, told to its owner: DOL's live status (`stage`), or the person's USCIS account or
 * consulate page (`progress`). What it moved to is the headline in that status's colour, whose case it is right under
 * it, then the strip with both.
 *
 * USCIS also updates a case with no new status: the same status comes in both, and the email says that, never that it
 * "moved" from a status to itself.
 *
 * When DOL decided it, "What comes next" follows the button: the same steps the public case alert carries
 * (convex/lib/alertNextSteps.ts), with the bulletin alert as the case's own switch on its Green card tab
 * (`forSavedCase`).
 */
import { EmailLayout, MainButton, NextStepsBlock, Para, Small, StatusRail, WhichCase } from "./components";
import { SITE_URL } from "../../convex/lib/links";
import { caseInSentence } from "../../convex/lib/caseLabel";
import type { NextSteps } from "../../convex/lib/alertNextSteps";
import { caseHeadline, progressTint, shownStatus as shown } from "../lib/emailHeadlines";
import { roadAfter } from "../lib/emailRoad";
import { termNotes } from "../lib/emailTerms";
import { programNoun, programOf } from "../lib/flagCaseNumber";
import { caseStatusTint } from "../lib/statusTone";

export interface StatusChangeProps {
  /** Beneficiary name ("" when the case names none) */
  beneficiaryName: string;
  /** Company/employer name ("" when the case names none) */
  companyName: string;
  /** The name its owner gave the case, when they gave one */
  roadName?: string;
  /** Previous status */
  previousStatus: string;
  /** New status */
  newStatus: string;
  /** Type of status change */
  changeType: "stage" | "progress";
  /** When the change occurred */
  changedAt: string;
  /** URL to view the case */
  caseUrl: string;
  /** Case reference number */
  caseNumber?: string;
  /** What comes next, when DOL has decided the case; null or omitted otherwise. */
  next?: NextSteps | null;
}

export function StatusChange({
  beneficiaryName,
  companyName,
  roadName,
  previousStatus,
  newStatus,
  changeType,
  changedAt,
  caseUrl,
  caseNumber,
  next = null,
}: StatusChangeProps) {
  const isNew = !previousStatus || previousStatus === "N/A";
  const quiet = !isNew && previousStatus === newStatus;
  const who = caseInSentence({ beneficiaryIdentifier: beneficiaryName, employerName: companyName, roadName }, "Your case");
  const program = caseNumber ? programOf(caseNumber) : null;
  const title = isNew
    ? "New case added"
    : quiet
      ? "USCIS updated this case, with no new status"
      : changeType === "stage" && program
        ? caseHeadline(program === "seasonal" ? "filing" : programNoun(program), newStatus, "This")
        : `Now: ${shown(newStatus)}`;
  const tint = changeType === "stage" ? caseStatusTint(newStatus) : progressTint(newStatus);
  return (
    <EmailLayout
      previewText={
        isNew
          ? `New case: ${who}, starting at ${shown(newStatus)}`
          : quiet
            ? `${who}: USCIS updated it, with no new status`
            : `${who} moved from ${shown(previousStatus)} to ${shown(newStatus)}`
      }
      hero={{ title, line: <WhichCase what={who} number={caseNumber} />, tint: quiet ? "blue" : tint }}
    >
      <StatusRail
        fromStatus={isNew || quiet ? undefined : shown(previousStatus)}
        toStatus={shown(newStatus)}
        tint={tint}
        nowLabel={isNew ? "Starting stage" : quiet ? "Still" : "Now"}
      />
      {quiet ? <Para>Your USCIS account shows an update with no new notice or status. USCIS doesn’t say what changed.</Para> : null}
      <Small>{`${isNew ? "Added" : quiet ? "Seen" : "Changed"} on ${changedAt}.`}</Small>
      {next ? null : termNotes([previousStatus, newStatus]).map((note) => <Small key={note}>{note}</Small>)}
      <MainButton href={caseUrl}>View case</MainButton>
      {next ? <NextStepsBlock next={next} road={program === "perm" && tint === "good" ? roadAfter("perm") : null} /> : null}
    </EmailLayout>
  );
}

StatusChange.PreviewProps = {
  beneficiaryName: "A. Rivera",
  companyName: "Globex Corporation",
  previousStatus: "Recruitment",
  newStatus: "ETA-9089 Filed",
  changeType: "stage",
  changedAt: "June 28, 2026",
  caseUrl: `${SITE_URL}/cases/abc123`,
  caseNumber: "PT-1042",
} satisfies StatusChangeProps;
