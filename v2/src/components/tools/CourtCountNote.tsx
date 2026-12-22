import { KeepWhole } from "@/components/ui/keep-whole";

/** EOIR's own page on correcting its clock (dated April 9 2025, read December 22 2026). */
const CORRECTIONS = "https://www.justice.gov/eoir/asylum-ead-clock-requests";

/**
 * Whose count matters for a case in court, and how to have the court's corrected. EOIR's policy (OPPM 25-01, parts II
 * and V, read December 22 2026): the court sends USCIS its count, which USCIS may use or set aside in deciding the work
 * permit; a request goes to the judge at a hearing, or in writing to the court, answered within 25 business days.
 * USCIS says the court line's days can't be relied on once a case came back from the Board, so `remanded` leaves them out.
 */
export function CourtCountNote({ remanded = false, className }: { remanded?: boolean; className?: string }) {
  return (
    <p className={className}>
      <KeepWhole>
        {"The count here is ours. The court keeps its own and sends it to USCIS, which decides the work permit. " +
          (remanded
            ? ""
            : "The court's line, 800-898-7180 (TDD 800-828-1120), gives its days, and USCIS says you can rely on them unless you lodged your " +
              "application at the court or your case came back from the Board of Immigration Appeals. ") +
          "If the court's count looks wrong, ask the judge at a hearing, or "}
      </KeepWhole>
      <a href={CORRECTIONS} target="_blank" rel="noopener noreferrer" className="link">
        ask in writing to have it corrected
      </a>
      . A written request gets an answer within 25 business days.
    </p>
  );
}
