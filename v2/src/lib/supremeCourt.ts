/** One immigration case at the Supreme Court, as the policy page lists it. */
export interface CourtCase {
  docket: string;
  /** The case's name, its people as initials. */
  name: string;
  /** The question the Court took, in its own words; null when it isn't printed here. */
  question: string | null;
  questionUrl: string | null;
  grantedOn: string | null;
  arguedOn: string | null;
  decidedOn: string | null;
  outcome: string;
  /** The Court's own one-paragraph summary of its ruling. */
  summary: string | null;
  opinionUrl: string | null;
  docketUrl: string;
  /** The day the Court's lists were read. */
  readOn: string;
}

/** How many cases the page prints with their text; the older ones are a line each. */
export const COURT_LEAD = 25;

/** The Court still has it. The builder says so: an old case can end with no decision day on the Court's list. */
export const isOpen = (c: Pick<CourtCase, "outcome">): boolean => c.outcome === "Not decided yet";

/** Where a case stands against today: an argument day still ahead is never told as past. */
export function courtStage(c: Pick<CourtCase, "grantedOn" | "arguedOn" | "decidedOn">, today: string): string {
  if (c.decidedOn) return "Decided";
  if (c.arguedOn) return c.arguedOn > today ? "Argument set" : c.arguedOn === today ? "Argued today" : "Argued, not decided yet";
  return "Taken, no argument day yet";
}
