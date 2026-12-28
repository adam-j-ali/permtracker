import { caseOneLine, shownWorker } from "@convex/lib/caseLabel";

/** The case a notice is about, as the list and the bell are given it (convex/notifications.ts). */
export interface NoticeCase {
  employerName?: string;
  beneficiaryIdentifier?: string;
  /** The name its owner gave the case. */
  roadName?: string;
  /** The account's own case or its family's, by the name its own page gives it. */
  ownName?: string;
  positionTitle?: string;
  caseStatus?: string;
}

/**
 * The line that says which case a notice is about: the name its owner gave it, whose it is and its employer on the
 * account's own, the employer with the job or the person on a firm's. Null when the case has nothing to say.
 */
export function noticeCaseLine(c: NoticeCase | null | undefined): string | null {
  if (!c) return null;
  if (c.roadName) return caseOneLine(c);
  if (c.ownName) return [c.ownName, c.employerName].filter(Boolean).join(", ");
  return c.employerName ? [c.employerName, c.positionTitle || shownWorker(c.beneficiaryIdentifier)].filter(Boolean).join(", ") : null;
}
