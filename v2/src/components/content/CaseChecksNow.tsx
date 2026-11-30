import { caseChecksSentence } from "@/lib/sweepSchedule";

/**
 * When the server re-checks undecided cases against DOL, as a sentence for an article: read from CASE_CHECKS, which
 * sweepSchedule.test.ts holds to the server's timer files, so an article never types a schedule that has moved.
 */
export function CaseChecksNow() {
  return <>{caseChecksSentence()}</>;
}
