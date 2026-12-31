/**
 * The words of a typed line that are filters: a state, a filing year or month, a fiscal year, a program or an outcome;
 * the rest stay words. Alone and pure, so the homepage's box reads a line without carrying the search's query and its
 * record sets (understand.ts builds the query from this).
 */
import type { Program, StatusGroup } from "./query";
import { US_STATE_NAMES } from "@/lib/usStateNames";

export interface LineWords {
  states: string[];
  programs: Program[];
  groups: StatusGroup[];
  filed: [string, string] | null;
  decided: [string, string] | null;
  /** The words left over, as typed. */
  rest: string;
  /** The words read as filters, as typed and in their order. */
  taken: string[];
}

/** A state's name, lower case, to its code: "new york" is NY. */
const STATE_BY_NAME = new Map(Object.entries(US_STATE_NAMES).map(([code, name]) => [name.toLowerCase(), code]));
/** The most words a state's name has ("district of columbia"). */
export const LONGEST_STATE_NAME = Math.max(...[...STATE_BY_NAME.keys()].map((n) => n.split(" ").length));

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
/** The state these words name, by its full name or its two letters in any case, or null. */
export function stateCodeOf(words: string): string | null {
  const code = words.toUpperCase();
  return STATE_BY_NAME.get(words.toLowerCase()) ?? (US_STATE_NAMES[code] ? code : null);
}

/** A month's name, its first three letters or "sept", to its number. */
function monthOf(word: string): number | null {
  const w = word.toLowerCase();
  if (w === "sept") return 9;
  const i = MONTHS.findIndex((m) => w === m || w === m.slice(0, 3));
  return i >= 0 ? i + 1 : null;
}

/** Years a filing can be in: the history's first files to a little past now. */
const FIRST_YEAR = 2000;
const LAST_YEAR = 2035;

const PROGRAM_WORDS: Record<string, Program> = {
  perm: "perm",
  lca: "lca",
  "h-1b": "lca",
  h1b: "lca",
  pwd: "pwd",
  "h-2a": "h2a",
  h2a: "h2a",
  "h-2b": "h2b",
  h2b: "h2b",
  "cw-1": "cw1",
  cw1: "cw1",
};
/** Two-word program names. */
const PROGRAM_PAIRS: Record<string, Program> = {
  "wage request": "pwd",
  "wage requests": "pwd",
  "prevailing wage": "pwd",
};
const OUTCOME_WORDS: Record<string, StatusGroup> = {
  certified: "approved",
  approved: "approved",
  denied: "denied",
  withdrawn: "withdrawn",
  pending: "waiting",
  waiting: "waiting",
};

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** A word with the punctuation around it left off ("texas," is texas). */
const bare = (w: string) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
const yearOf = (w: string): number | null => {
  if (!/^\d{4}$/.test(w)) return null;
  const y = Number(w);
  return y >= FIRST_YEAR && y <= LAST_YEAR ? y : null;
};

/** `states: false` leaves state names and codes as words: the one box reads a name in the words before any state. */
export function readLineWords(line: string, { states: readStates = true }: { states?: boolean } = {}): LineWords {
  const words = line.trim().split(/\s+/).filter(Boolean);
  const used = new Array<boolean>(words.length).fill(false);
  const taken: { at: number; text: string }[] = [];
  const take = (from: number, count: number) => {
    for (let i = from; i < from + count; i++) used[i] = true;
    taken.push({ at: from, text: words.slice(from, from + count).join(" ") });
  };
  const lower = (i: number) => bare(words[i] ?? "").toLowerCase();

  const states: string[] = [];
  const programs: Program[] = [];
  const groups: StatusGroup[] = [];
  let filed: [string, string] | null = null;
  let decided: [string, string] | null = null;

  for (let i = 0; i < words.length; i++) {
    if (used[i]) continue;
    // A state's full name, the longest first ("west virginia" before "virginia").
    let matched = false;
    for (let n = readStates ? Math.min(LONGEST_STATE_NAME, words.length - i) : 0; n >= 1 && !matched; n--) {
      const name = Array.from({ length: n }, (_, k) => lower(i + k)).join(" ");
      const code = STATE_BY_NAME.get(name);
      if (code && !states.includes(code)) {
        states.push(code);
        take(i, n);
        matched = true;
      }
    }
    if (matched) continue;
    const raw = bare(words[i]!);
    // A state's code only in capitals: "in", "or" and "me" are words.
    if (readStates && /^[A-Z]{2}$/.test(raw) && US_STATE_NAMES[raw]) {
      if (!states.includes(raw)) states.push(raw);
      take(i, 1);
      continue;
    }
    const w = raw.toLowerCase();
    const pair = i + 1 < words.length ? `${w} ${lower(i + 1)}` : "";
    if (pair && PROGRAM_PAIRS[pair]) {
      if (!programs.includes(PROGRAM_PAIRS[pair]!)) programs.push(PROGRAM_PAIRS[pair]!);
      take(i, 2);
      continue;
    }
    if (PROGRAM_WORDS[w]) {
      if (!programs.includes(PROGRAM_WORDS[w]!)) programs.push(PROGRAM_WORDS[w]!);
      take(i, 1);
      continue;
    }
    if (OUTCOME_WORDS[w]) {
      if (!groups.includes(OUTCOME_WORDS[w]!)) groups.push(OUTCOME_WORDS[w]!);
      take(i, 1);
      continue;
    }
    // A fiscal year: decided from Oct 1 before it to Sep 30.
    const fy = /^fy(\d{4})$/.exec(w);
    if (fy && !decided && yearOf(fy[1]!)) {
      const y = Number(fy[1]);
      decided = [`${y - 1}-10-01`, `${y}-09-30`];
      take(i, 1);
      continue;
    }
    if (filed) continue;
    // A month written as digits, "2026-04".
    const ym = /^(\d{4})-(\d{2})$/.exec(w);
    if (ym && yearOf(ym[1]!) && Number(ym[2]) >= 1 && Number(ym[2]) <= 12) {
      const [y, m] = [Number(ym[1]), Number(ym[2])];
      filed = [`${y}-${pad(m)}-01`, `${y}-${pad(m)}-${pad(lastDay(y, m))}`];
      take(i, 1);
      continue;
    }
    // A month's name and its year, "april 2026".
    const month = monthOf(w);
    const nextYear = i + 1 < words.length ? yearOf(lower(i + 1)) : null;
    if (month && nextYear) {
      filed = [`${nextYear}-${pad(month)}-01`, `${nextYear}-${pad(month)}-${pad(lastDay(nextYear, month))}`];
      take(i, 2);
      continue;
    }
    // A year alone: filed in it.
    const year = yearOf(w);
    if (year) {
      filed = [`${year}-01-01`, `${year}-12-31`];
      take(i, 1);
    }
  }

  const rest = words.filter((_, i) => !used[i]).join(" ");
  return { states, programs, groups, filed, decided, rest, taken: taken.sort((x, y) => x.at - y.at).map((t) => t.text) };
}
