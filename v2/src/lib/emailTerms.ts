/**
 * The terms an email can't assume, each in a few plain words. `gloss` goes in brackets after the term where the email
 * writes the sentence; `note` is a line of its own where the term comes in data or a shared step. Each keeps the sense
 * of its entry in src/lib/glossary.ts.
 */
export const EMAIL_TERMS = {
  rfi: { term: /\bRFI\b/, gloss: "request for information", note: "RFI is a request for information: DOL's question to the employer before it decides." },
  balca: { term: /\bBALCA\b/, gloss: "the DOL judges who review PERM denials", note: "BALCA is the panel of DOL judges that reviews PERM denials." },
  lca: { term: /\bLCA\b/, gloss: "the wage filing an H-1B needs", note: "An LCA is a labor condition application: the wage and conditions filing an H-1B petition needs." },
  prevailingWage: { term: /\bprevailing wage\b/i, gloss: "the wage DOL sets for the job", note: "The prevailing wage is the wage DOL sets for the job before recruitment." },
  priorityDate: { term: /\bpriority date\b/i, gloss: "your place in the visa line", note: "Your priority date is your place in the visa line." },
} as const;

/** The note for each term that appears anywhere in these texts, once each. */
export function termNotes(texts: readonly (string | null | undefined)[]): string[] {
  const all = texts.filter(Boolean).join(" ");
  return Object.values(EMAIL_TERMS).filter(({ term }) => term.test(all)).map(({ note }) => note);
}

/** Every text a "What comes next" block prints. */
export function stepTexts(
  next: { steps: readonly { title?: string; body?: string; link?: { text?: string } | null }[]; links: readonly { text?: string }[] } | null | undefined,
): (string | undefined)[] {
  return next ? [...next.steps.flatMap((s) => [s.title, s.body, s.link?.text]), ...next.links.map((l) => l.text)] : [];
}
