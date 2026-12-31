/**
 * A typed line asking what an employer pays H-1B workers ("google h1b salary", "microsoft software engineer h1b
 * salary", "data scientist salary at amazon"), read into the ways its words can split into an employer and a job.
 * Which split is real needs the names and titles, so the search's route settles that (find.ts). Pure.
 */
export interface SalarySplit {
  employer: string | null;
  job: string | null;
}

const H1B = /\bh[ -]?1[ -]?b\b/g;
const PAY = "salary|salaries|wage|wages|pay";
const PAY_WORD = new RegExp(`\\b(?:${PAY})\\b`, "g");
const PAY_AT = new RegExp(`^(.+?) (?:${PAY}) (?:at|@) (.+)$`);
/** Words that say what kind of page is wanted, never part of a name or a title. */
const BESIDE = /\b(?:visa|lookup|database|search|checker|finder)\b/g;
/** Other questions about H-1B pay: a level, a floor, a rule. */
const OTHER = /\b(?:prevailing|level|levels|lottery|cap|minimum|enough|required|increase|transfer|amendment)\b/;
/** The most words split every way. */
const WORDS_MAX = 8;

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

/** The splits to try, best first; an empty list for the lookup itself ("h1b salary lookup"); null for any other line. */
export function salaryAsked(line: string): SalarySplit[] | null {
  const text = tidy(line.toLowerCase().replace(/[?.,!]+/g, " "));
  if (OTHER.test(text)) return null;
  const h1b = text.search(H1B) >= 0;
  const words = tidy(text.replace(H1B, " ").replace(BESIDE, " "));
  const at = PAY_AT.exec(words);
  if (at) return [{ job: at[1]!, employer: at[2]! }];
  if (!h1b || words.search(PAY_WORD) < 0) return null;
  const rest = tidy(words.replace(PAY_WORD, " ")).split(" ").filter(Boolean);
  if (rest.length === 0) return [];
  if (rest.length > WORDS_MAX) return null;
  const whole = rest.join(" ");
  const splits: SalarySplit[] = [{ employer: whole, job: null }, { employer: null, job: whole }];
  for (let i = 1; i < rest.length; i++) {
    const [head, tail] = [rest.slice(0, i).join(" "), rest.slice(i).join(" ")];
    splits.push({ employer: head, job: tail }, { employer: tail, job: head });
  }
  return splits;
}
