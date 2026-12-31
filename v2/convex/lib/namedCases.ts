/**
 * Which of an account's cases somebody's words name: "P. Venter also had a radio ad" is about P. Venter's case, whatever
 * page is open. A worker's name decides when one is said; the employer's does only when no worker is.
 */
import { shownWorker, WORKER_PLACEHOLDER, type CaseNameParts } from "./caseLabel";

const NOT_NAME = /[^\p{L}\p{N}]+/u;
const tokensOf = (s: string | null | undefined): string[] => (s ?? "").split(NOT_NAME).filter(Boolean);
/** What follows a company's own name. */
const SUFFIXES = new Set(["inc", "llc", "corp", "corporation", "ltd", "limited", "co", "company", "lp", "llp", "pllc", "plc", "pc"]);
/** First words so common in company names and in sentences that alone they name nobody. */
const COMMON = new Set(["united", "american", "national", "global", "general", "first", "north", "south", "great", "state", "states", "university"]);

interface Said {
  /** The words in lower case, one space apart, with a space at each end. */
  phrase: string;
  /** Each word as it was typed. */
  words: ReadonlySet<string>;
}

const saidOf = (text: string): Said => {
  const words = tokensOf(text);
  return { phrase: ` ${words.join(" ").toLowerCase()} `, words: new Set(words) };
};
const saysPhrase = (said: Said, tokens: readonly string[]): boolean =>
  tokens.join(" ").length >= 3 && said.phrase.includes(` ${tokens.join(" ").toLowerCase()} `);
/** One word of a name counts only typed as a name: "Venter", never "venter". */
const saysName = (said: Said, name: string): boolean => said.words.has(name) || said.words.has(name.toUpperCase());

function saysWorker(said: Said, c: CaseNameParts): boolean {
  if (!c.beneficiaryIdentifier || c.beneficiaryIdentifier === WORKER_PLACEHOLDER) return false;
  const name = tokensOf(shownWorker(c.beneficiaryIdentifier));
  const last = name[name.length - 1] ?? "";
  return (name.length > 1 && saysPhrase(said, name)) || (last.length >= 4 && saysName(said, last));
}

function saysEmployer(said: Said, c: CaseNameParts): boolean {
  const name = tokensOf(c.employerName);
  while (name.length > 1 && SUFFIXES.has(name[name.length - 1]!.toLowerCase())) name.pop();
  const first = name[0] ?? "";
  return (name.length > 1 && saysPhrase(said, name)) || (first.length >= 4 && !COMMON.has(first.toLowerCase()) && saysName(said, first));
}

/** The cases `text` names, and by what: a worker's name when it says one, else the employer's. */
export function casesNamedIn<C extends CaseNameParts>(text: string, cases: readonly C[]): { by: "worker" | "employer"; cases: C[] } {
  const said = saidOf(text);
  const byWorker = cases.filter((c) => saysWorker(said, c));
  return byWorker.length > 0 ? { by: "worker", cases: byWorker } : { by: "employer", cases: cases.filter((c) => saysEmployer(said, c)) };
}
