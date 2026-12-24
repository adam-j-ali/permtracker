/**
 * The homepage box's examples, one of each kind it takes, in its label's order of use: an employer, a case number, a
 * receipt, a law firm, a job and a question. A number shows only how it starts, never whole (a whole one reads as already typed),
 * and each fits the field at 320px (17 characters, hero-placeholder.test.ts). The box goes through them while nobody is
 * using it (src/hooks/useCyclingExample.ts). Plain module, so a server page can hand them on.
 */
export const FIND_EXAMPLES = [
  "Try Microsoft",
  "Try G-100-26…",
  "Try IOE09…",
  "Try Fragomen",
  "Try engineer",
  "How long is PERM?",
] as const;

/** The court decisions box's examples, in its note's words: a court's city, then a country. An employer or a case
 *  number there finds nothing. */
export const COURT_FIND_EXAMPLES = ["Try Miami", "Try Honduras"] as const;
