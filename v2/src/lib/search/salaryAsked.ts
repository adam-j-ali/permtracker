/**
 * A typed line asking what an employer pays H-1B workers ("google h1b salary", "microsoft software engineer h1b
 * salary", "data scientist salary at amazon"), read into the ways its words can split into an employer and a job.
 * Which split is real needs the names and titles, so the search's route settles that (find.ts). Pure.
 */
import { LONGEST_STATE_NAME, stateCodeOf } from "./lineWords";

/** How a line opens when it's a question. */
export const QUESTION_OPENS = /^(?:what|how|why|when|does|do|can|is|are)\b/i;

export interface SalarySplit {
  employer: string | null;
  job: string | null;
}

const H1B = /\bh[ -]?1[ -]?b\b/g;
const PAY = "salary|salaries|wage|wages|pay";
const PAY_WORD = new RegExp(`\\b(?:${PAY})\\b`, "g");
const PAY_ONLY = /^(?:salary|salaries|wage|wages|pay)$/;
const PAY_AT = new RegExp(`^(.+?) (?:${PAY}) (?:at|@) (.+)$`);
/** Words that say what kind of page is wanted, never part of a name or a title. */
const BESIDE = /\b(?:visa|lookup|database|search|checker|finder)\b/g;
/** Other questions about H-1B pay: a level, a floor, a rule, a tax. */
const OTHER =
  /\b(?:prevailing|level|levels|lottery|cap|minimum|threshold|enough|required|requirements?|rules?|weighted|increase|raise|transfer|amendment|tax|taxes|bonus|stock|include[sd]?|including)\b/;
/** Two letters that are also words or parts of names: a state only in capitals or after "in". */
const ALSO_WORDS = new Set(["al", "co", "de", "hi", "in", "la", "me", "oh", "ok", "or"]);
/** Words before a state's name that make it part of a name ("University of Washington") or the employer ("at Texas"). */
const NAME_BEFORE = new Set(["of", "at", "@"]);
/** The most words split every way. */
const WORDS_MAX = 8;

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

export interface SalaryAsk {
  /** The splits to try, best first; empty when the line names no employer and no job. */
  splits: SalarySplit[];
  /** The state the line names, as its code. */
  state: string | null;
}

/**
 * The state a line names, and the line without it: "in <state>" anywhere, or the state it ends on (the pay words after
 * it aside). `typed` holds the same words as written, so two capitals are read as a state.
 */
function takeState(words: string[], typed: ReadonlySet<string>): { state: string | null; words: string[] } {
  let end = words.length;
  while (end > 0 && PAY_ONLY.test(words[end - 1]!)) end--;
  const found = (from: number, to: number) => {
    const named = words.slice(from, to).join(" ");
    return named.length === 2 && ALSO_WORDS.has(named) && !typed.has(named.toUpperCase()) && words[from - 1] !== "in" ? null : stateCodeOf(named);
  };
  for (let n = LONGEST_STATE_NAME; n >= 1; n--) {
    for (let from = 0; from + n <= words.length; from++) {
      const afterIn = words[from - 1] === "in";
      if (!afterIn && (from + n !== end || NAME_BEFORE.has(words[from - 1] ?? ""))) continue;
      const state = found(from, from + n);
      if (!state) continue;
      // "Washington DC" is the district, both words.
      const start = state === "DC" && words[from - 1] === "washington" ? from - 1 : from;
      const before = words.slice(0, words[start - 1] === "in" ? start - 1 : start);
      return { state, words: [...before, ...words.slice(from + n)] };
    }
  }
  return { state: null, words };
}

/** What a line asks, for the lookup; null for any other line. */
export function salaryAsked(line: string): SalaryAsk | null {
  const written = tidy(line.replace(/[?.,!]+/g, " "));
  const text = written.toLowerCase();
  if (OTHER.test(text) || QUESTION_OPENS.test(text)) return null;
  const h1b = text.search(H1B) >= 0;
  const typed = new Set(written.split(" ").filter((w) => /^[A-Z]{2}$/.test(w)));
  const { state, words: kept } = takeState(tidy(text.replace(H1B, " ").replace(BESIDE, " ")).split(" "), typed);
  const words = kept.join(" ");
  const at = PAY_AT.exec(words);
  if (at) return { splits: [{ job: at[1]!, employer: at[2]! }], state };
  if (!h1b || words.search(PAY_WORD) < 0) return null;
  const rest = tidy(words.replace(PAY_WORD, " ")).split(" ").filter(Boolean);
  if (rest.length === 0) return { splits: [], state };
  if (rest.length > WORDS_MAX) return null;
  const whole = rest.join(" ");
  const splits: SalarySplit[] = [{ employer: whole, job: null }, { employer: null, job: whole }];
  for (let i = 1; i < rest.length; i++) {
    const [head, tail] = [rest.slice(0, i).join(" "), rest.slice(i).join(" ")];
    splits.push({ employer: head, job: tail }, { employer: tail, job: head });
  }
  return { splits, state };
}
