import { KeepWhole } from "@/components/ui/keep-whole";
import { COURT_CORRECTIONS_URL, COURT_COUNT_AFTER, COURT_COUNT_LINK, courtCountWords } from "@/lib/asylumClockWords";

/**
 * Whose count matters for a case in court, and how to have the court's corrected. EOIR's policy (OPPM 25-01, parts II
 * and V, read December 22 2026): the court sends USCIS its count, which USCIS may use or set aside in deciding the work
 * permit; a request goes to the judge at a hearing, or in writing to the court, answered within 25 business days.
 * USCIS says the court line's days can't be relied on once a case came back from the Board, so `remanded` leaves them out.
 */
export function CourtCountNote({ remanded = false, className }: { remanded?: boolean; className?: string }) {
  return (
    <p className={className}>
      <KeepWhole>{courtCountWords(remanded)}</KeepWhole>
      <a href={COURT_CORRECTIONS_URL} target="_blank" rel="noopener noreferrer" className="link">
        {COURT_COUNT_LINK}
      </a>
      {COURT_COUNT_AFTER}
    </p>
  );
}
