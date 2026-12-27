/**
 * Immigration court cases one by one (Dec 27 2026): every decision of the ten fiscal years the counts cover, and every
 * case still waiting, from the case file scripts/ingest_eoir_courts.py writes beside those counts (its layout is
 * scripts/lib_eoir_cases.py's). They're listed under the same filters and words as the counts (courts.ts), in any
 * column's order, a page at a time.
 *
 * OWNS: the plan that reads a page and its count, the rows as the site shows them, what each ending means in plain words,
 * an opened row's facts, and the file a reader downloads. A plain module: the page, the route and the tests read it.
 *
 * NARROWED FIRST. A list needs a court, a judge, a nationality or a range of days (a fiscal year is one); the search box's
 * words count when they name a court, a judge or a nationality. With none of them there's nothing to list, and the page
 * says what to pick.
 *
 * WHAT A ROW HAS. The days are exact, and a coded value is EOIR's own code, named as the counts name it. A row's number is
 * the case file's, never EOIR's. Nothing on a row says who the person is, and the file holds none of what LEFT_OUT names.
 */

import type { CsvSpec } from "@/lib/lists/csv";
import { OUTCOMES } from "@/lib/eoirCourts";
import { formatInt } from "@/lib/format";
import type { CaseStatusTint } from "@/lib/statusTone";
import { dayFromNumber, dayNumber, daysBetween } from "@/lib/time";
import { boundEnd, boundStart, fiscalYearSpan, longDate } from "@convex/lib/months";

import {
  CASE_COLUMNS,
  COURT_DIM_LABEL,
  courtValueLabel,
  DECISION_DIMS,
  FIRST_CASE_SORT,
  MEASURE_LABEL,
  NAME_DIMS,
  NO_CASES,
  OUTCOME_VALUES,
  pickedCodes,
  wordCodes,
  type CaseColumn,
  type CaseKind,
  type CaseSort,
  type CasesAsk,
  type CourtAsk,
  type CourtDim,
  type CourtName,
  type CourtRow,
  type NameDim,
  type OutcomeValue,
} from "./courts";

/** What EOIR's file has on a case that no row here holds, for the pages that list them. */
export const LEFT_OUT = "EOIR's case numbers, the person's language, sex and birth date, the day they entered, their city, state or zip code, where they were held, their attorney, and whether they asked for asylum";

/** What a list of cases needs before it can be read, in the words the page and the API say it. */
export const PICK_FIRST = "Pick a court, a judge, a nationality or a range of days to list the cases.";

const TABLE: Record<CaseKind, string> = { decided: "eoir_cases_decided", waiting: "eoir_cases_waiting" };
/** The day each kind is listed by. */
const DAY: Record<CaseKind, "decided" | "hearing"> = { decided: "decided", waiting: "hearing" };
/** The filters that make a list short enough to read: the file has an index on each. */
const NARROWS: readonly CourtDim[] = ["court", "judge", "nationality"];
/** The coded columns with an outcome's key and EOIR's own decision among them. */
const CODED = [...NAME_DIMS, "outcome", "decision"] as const;
/** Days before and after every one in the file, for a range with an open end. */
const FAR = 1_000_000;

type Arg = string | number;

/** Whether an ask names something that narrows the list, before the words are read. */
export function picksCases(ask: CourtAsk): boolean {
  const { from, to, kind } = ask.cases;
  return !!from || !!to || NARROWS.some((d) => ask.filters[d].length > 0) || (kind !== "waiting" && ask.filters.fy.length > 0);
}

/** The cases one row of the counts stands for: its own values narrowing the view's filters. Null when they're too many to list. */
export function rowCases(ask: CourtAsk, key: CourtRow["key"]): CourtAsk | null {
  const filters = { ...ask.filters };
  for (const [dim, value] of Object.entries(key) as [CourtDim, string][]) {
    filters[dim] = [dim === "absentia" || dim === "represented" ? (value === "1" ? "yes" : "no") : value || "-"];
  }
  const listed: CourtAsk = { ...ask, filters, cases: { ...NO_CASES, kind: "decided" } };
  return picksCases(listed) ? listed : null;
}

export const caseSort = (ask: CasesAsk): CaseSort | null => (ask.kind ? (ask.sort ?? FIRST_CASE_SORT[ask.kind]) : null);

/** The days a list covers, as day numbers: the range, or each picked fiscal year's part of it. Null for every day. */
function spansOf(ask: CourtAsk, kind: CaseKind): [number, number][] | null {
  const { from, to } = ask.cases;
  const years = kind === "decided" ? ask.filters.fy : [];
  if (!from && !to && !years.length) return null;
  const [first, last] = [from ? dayNumber(from) : -FAR, to ? dayNumber(to) : FAR];
  if (!years.length) return [[first, last]];
  return years.flatMap((fy): [number, number][] => {
    const year = fiscalYearSpan(Number(fy));
    const span: [number, number] = [Math.max(first, dayNumber(boundStart(year.from))), Math.min(last, dayNumber(boundEnd(year.to)) - 1)];
    return span[0] <= span[1] ? [span] : [];
  });
}

/** A coded column is one of these codes: the file's own numbers for them, so a number never outlives its month's file. */
function codeIs(column: NameDim | "outcome", codes: readonly string[]): string {
  const ids = `(SELECT id FROM eoir_case_codes WHERE dim = '${column}' AND code`;
  return codes.length === 1 ? `${column} = ${ids} = ?)` : `${column} IN ${ids} IN (${codes.map(() => "?").join(", ")}))`;
}

export interface CasePlan {
  sql: string;
  args: Arg[];
  countSql: string;
  countArgs: Arg[];
  /** What couldn't be read or doesn't narrow these cases, in words. */
  refused: string[];
  /** Nothing narrows the list, so it isn't read. */
  needs: boolean;
  /** Nothing can match, so it needs no read. */
  empty: boolean;
}

function orderOf(kind: CaseKind, { key, dir }: CaseSort): string {
  const down = dir === "desc";
  // The rows are numbered in day order (lib_eoir_cases.py), so the list's own day needs no sort: the decisions oldest
  // first, the waiting cases from the soonest hearing, the ones past and the ones with none after.
  if (key === DAY[kind] && (kind === "decided" || !down)) return `t.id ${dir}`;
  const ties = `t.id ${kind === "decided" ? "DESC" : "ASC"}`;
  if (key === "represented") return `t.represented ${dir}, ${ties}`;
  // A value nobody recorded comes last whichever way the column runs.
  const none = key === "decided" || key === "hearing" || key === "received" ? `t.${key} IS NULL` : `t.${key} = 0`;
  return `${none}, t.${key} ${dir}, ${ties}`;
}

/** The read of one page of cases and their count. Every value goes in as an argument; `names` are the coded values'. */
export function planCases(ask: CourtAsk, text: string | null, names: readonly CourtName[], page: number, per: number): CasePlan {
  const kind = ask.cases.kind ?? "decided";
  const refused: string[] = [];
  const parts: string[] = [];
  const args: Arg[] = [];
  let empty = false;
  let narrowed = picksCases(ask);
  const add = (part: string, ...values: Arg[]) => {
    parts.push(part);
    args.push(...values);
  };

  const unused = kind === "waiting" ? DECISION_DIMS.filter((d) => ask.filters[d].length > 0) : [];
  if (unused.length) {
    refused.push(`${unused.map((d) => COURT_DIM_LABEL[d]).join(", ")}: about a judge's decision, so the cases still waiting aren't narrowed by it`);
  }
  for (const dim of [...NAME_DIMS, "outcome"] as const) {
    const values = ask.filters[dim];
    if (!values.length || (kind === "waiting" && dim === "outcome")) continue;
    const codes = pickedCodes(dim, values, names, refused);
    if (codes.length) add(codeIs(dim, codes), ...codes);
    else empty = true;
  }
  for (const dim of kind === "waiting" ? (["represented"] as const) : (["represented", "absentia"] as const)) {
    const [yes, no] = [ask.filters[dim].includes("yes"), ask.filters[dim].includes("no")];
    if (yes !== no) add(`${dim} = ?`, yes ? 1 : 0);
  }
  for (const either of wordCodes(text, names, refused)) {
    if (either.length) add(`(${either.map((e) => codeIs(e.dim, e.codes)).join(" OR ")})`, ...either.flatMap((e) => e.codes));
    else empty = true;
    if (either.some((e) => NARROWS.includes(e.dim))) narrowed = true;
  }
  const spans = spansOf(ask, kind);
  if (spans && !spans.length) empty = true;
  if (spans?.length) {
    const day = DAY[kind];
    const [first, last] = [Math.min(...spans.map((s) => s[0])), Math.max(...spans.map((s) => s[1]))];
    // The days' row numbers bound the read; each row's own day decides it.
    const days = `FROM eoir_case_days WHERE waiting = ${kind === "waiting" ? 1 : 0} AND day BETWEEN ? AND ?`;
    add(`t.id BETWEEN (SELECT MIN(first_id) ${days}) AND (SELECT MAX(first_id + n - 1) ${days})`, first, last, first, last);
    add(`(${spans.map(() => `${day} BETWEEN ? AND ?`).join(" OR ")})`, ...spans.flat());
  }

  const where = parts.join(" AND ");
  const cols = CASE_COLUMNS[kind].filter((c) => !(CODED as readonly string[]).includes(c)).map((c) => `t.${c}`);
  if (kind === "decided") cols.push("t.absentia");
  const coded = CODED.filter((c) => kind === "decided" || (c !== "outcome" && c !== "decision"));
  const code = (c: string, of: "code" | "name") => `(SELECT ${of} FROM eoir_case_codes WHERE dim = '${c}' AND id = t.${c})`;
  const shown = [...cols, ...coded.map((c) => `${code(c, "code")} AS ${c}`), ...(kind === "decided" ? [`${code("decision", "name")} AS eoir_words`] : [])];
  // The page's rows are found first and named after, so no name is looked up for a row that isn't shown.
  const found = `SELECT t.* FROM ${TABLE[kind]} AS t WHERE ${where} ORDER BY ${orderOf(kind, ask.cases.sort ?? FIRST_CASE_SORT[kind])} LIMIT ? OFFSET ?`;
  return {
    sql: `SELECT t.id, ${shown.join(", ")} FROM (${found}) AS t`,
    args: [...args, per, (Math.max(1, page) - 1) * per],
    countSql: `SELECT f.as_of, f.first_fy, f.last_fy, (SELECT COUNT(*) FROM ${TABLE[kind]} AS t WHERE ${where}) AS n FROM eoir_case_file AS f`,
    countArgs: args,
    refused,
    needs: !narrowed && !empty,
    empty,
  };
}

// ── The rows ────────────────────────────────────────────────────────────────

export interface CourtCase {
  /** The case file's own row number, for a list's keys. */
  id: number;
  decided: string | null;
  hearing: string | null;
  received: string | null;
  /** EOIR's codes, "" for none recorded; the answer's names say what each is. */
  court: string;
  judge: string;
  nationality: string;
  custody: string;
  case_type: string;
  represented: boolean;
  outcome: OutcomeValue | null;
  absentia: boolean;
  /** EOIR's code for the decision under its case type ("RMV X"), and EOIR's own words for it. */
  decision: string | null;
  eoirWords: string | null;
}

export interface CaseAnswer {
  kind: CaseKind;
  rows: CourtCase[];
  total: number;
  /** The day EOIR's file is dated, with the first and last fiscal year of its decisions; null when nothing was read. */
  file: { asOf: string; firstFy: number; lastFy: number } | null;
  page: number;
  per: number;
  refused: string[];
  /** Nothing narrows the list: PICK_FIRST says what to pick. */
  needs: boolean;
}

const dayOf = (v: unknown): string | null => (v === null || v === undefined ? null : dayFromNumber(Number(v)));
const text = (v: unknown): string => (v === null || v === undefined ? "" : String(v));

function caseOf(r: Record<string, unknown>): CourtCase {
  return {
    id: Number(r.id),
    decided: dayOf(r.decided),
    hearing: dayOf(r.hearing),
    received: dayOf(r.received),
    court: text(r.court),
    judge: text(r.judge),
    nationality: text(r.nationality),
    custody: text(r.custody),
    case_type: text(r.case_type),
    represented: Number(r.represented) === 1,
    outcome: OUTCOME_VALUES.find((o) => o === r.outcome) ?? null,
    absentia: Number(r.absentia ?? 0) === 1,
    decision: text(r.decision) || null,
    eoirWords: text(r.eoir_words) || null,
  };
}

export type CaseReader = (sql: string, args: Arg[]) => Promise<Record<string, unknown>[]>;

/** One page of a search's court cases with how many match, read through `read`. */
export async function courtCases(
  ask: CourtAsk,
  words: string | null,
  names: readonly CourtName[],
  page: number,
  per: number,
  read: CaseReader,
): Promise<CaseAnswer> {
  const plan = planCases(ask, words, names, page, per);
  const answer = { kind: ask.cases.kind ?? ("decided" as const), page, per, refused: plan.refused, needs: plan.needs };
  if (plan.needs || plan.empty) return { ...answer, rows: [], total: 0, file: null };
  const [found, counted] = await Promise.all([read(plan.sql, plan.args), read(plan.countSql, plan.countArgs)]);
  const file = counted[0];
  if (!file) throw new Error("the court case file says nothing of itself");
  return {
    ...answer,
    rows: found.map(caseOf),
    total: Number(file.n),
    file: { asOf: text(file.as_of), firstFy: Number(file.first_fy), lastFy: Number(file.last_fy) },
  };
}

// ── In words ────────────────────────────────────────────────────────────────

export interface Ending {
  label: string;
  tint: CaseStatusTint;
  /** What it means for the person, in a sentence; EOIR's own words stand alone where they say no more than that. */
  means: string | null;
}

const OUTCOME_TINT: Record<OutcomeValue, CaseStatusTint> = {
  removal: "bad",
  protection: "good",
  relief: "good",
  voluntary_departure: "wait",
  terminated: "aside",
  other: "flat",
  none: "flat",
};

const TO_THE_BOARD = "The case passed to the Board of Immigration Appeals.";
const PERSECUTED = "to the country where they'd likely be persecuted (withholding of removal)";
const TORTURED = "to the country where they'd likely be tortured (withholding under the Convention Against Torture)";
const DEFERRED = "to the country where they'd likely be tortured, for as long as that danger lasts (deferral under the Convention Against Torture)";
const BEHIND_ORDER = "The judge ordered removal, but the person can't be sent";

/** What a decision means by EOIR's case type and code: the removal cases' first, then the other kinds of case. */
const MEANS: Record<string, string> = {
  "RMV E": `${BEHIND_ORDER} ${PERSECUTED}.`,
  "RMV Z": `${BEHIND_ORDER} ${TORTURED}.`,
  "RMV G": `${BEHIND_ORDER} ${DEFERRED}.`,
  "RMV W": "The person took back their request to enter the country, so no removal order was made.",
  "RMV J": TO_THE_BOARD,
  "DEP J": TO_THE_BOARD,
};
const OUTCOME_MEANS: Partial<Record<OutcomeValue, string>> = {
  removal: "The judge ordered the person removed from the United States.",
  protection: `${BEHIND_ORDER} to the country where they'd likely be persecuted or tortured.`,
  relief: "The judge granted a way to stay, such as asylum, cancellation of removal or a green card.",
  voluntary_departure: "The judge let the person leave on their own by a set day, in place of a removal order.",
  terminated: "The judge ended the case with no removal order.",
};
const IN_ABSENTIA = "The person wasn't in court, so the judge ordered removal without them (in absentia).";

/** The endings of the cases EOIR's outcome table doesn't sort, by case type and code. */
const OTHER_CASES: Record<string, Ending> = {
  "CFR V": { label: "Credible fear found", tint: "good", means: "The judge found a credible fear of persecution or torture, so the person can ask for protection in full." },
  "CFR A": { label: "No credible fear found", tint: "bad", means: "The judge agreed with the asylum officer that there was no credible fear, so the person can be removed." },
  "RFR V": { label: "Reasonable fear found", tint: "good", means: "The judge found a reasonable fear of persecution or torture, so the person can ask for protection from removal." },
  "RFR A": { label: "No reasonable fear found", tint: "bad", means: "The judge agreed with the asylum officer that there was no reasonable fear, so the person can be removed." },
};
/** The same cases' other codes, which mean the same under every case type. */
const OTHER_CODES: Record<string, Ending> = {
  G: { label: "Granted", tint: "good", means: "The judge granted what the person asked for." },
  E: { label: "Protection granted", tint: "good", means: `The person can't be sent ${PERSECUTED}.` },
  Z: { label: "Protection granted", tint: "good", means: `The person can't be sent ${TORTURED}.` },
  H: { label: "Protection granted", tint: "good", means: `The person can't be sent ${DEFERRED}.` },
  D: { label: "Denied", tint: "bad", means: "The judge denied what the person asked for." },
  A: { label: "Abandoned", tint: "flat", means: "The judge treated the request as given up." },
  W: { label: "Withdrawn", tint: "withdrawn", means: "The person took the request back." },
  T: { label: "Terminated", tint: "aside", means: "The judge ended the case." },
  U: { label: "Dismissed", tint: "aside", means: "The judge dismissed the case." },
  J: { label: "Passed to the Board", tint: "flat", means: TO_THE_BOARD },
};
/** The case types whose codes OTHER_CODES reads: a request the person made. */
const REQUESTS = ["AOC", "WHO", "NAC"];

/** How a decided case ended: its chip's words and colour, and what it means for the person. */
export function caseEnding(c: Pick<CourtCase, "outcome" | "absentia" | "decision" | "eoirWords">): Ending {
  const outcome = c.outcome ?? "none";
  const [type, code] = (c.decision ?? "").split(" ");
  if (outcome === "none") {
    const own = OTHER_CASES[c.decision ?? ""] ?? (REQUESTS.includes(type ?? "") ? OTHER_CODES[code ?? ""] : undefined);
    if (own) return own;
    const words = c.eoirWords?.trim();
    return { label: words ? words.charAt(0).toUpperCase() + words.slice(1).toLowerCase() : "Decided", tint: "flat", means: null };
  }
  const missed = outcome === "removal" && c.absentia;
  return {
    label: missed ? MEASURE_LABEL.in_absentia : OUTCOMES.find((o) => o.key === outcome)!.label,
    tint: OUTCOME_TINT[outcome],
    means: missed ? IN_ABSENTIA : (MEANS[c.decision ?? ""] ?? OUTCOME_MEANS[outcome] ?? null),
  };
}

const CUSTODY: Record<string, string> = {
  D: "EOIR lists the person as detained.",
  R: "EOIR lists the person as released from detention.",
  N: "EOIR lists the person as never detained.",
};

const daysWords = (n: number) => `${formatInt(n)} ${n === 1 ? "day" : "days"}`;

/** A waiting case's hearing against the file's day: ahead of it, or the last one behind it. */
export const hearingAhead = (c: Pick<CourtCase, "hearing">, asOf: string | null): boolean => !!c.hearing && !!asOf && c.hearing >= asOf;

/** What an opened row says, a sentence at a time. `asOf` is the file's day; `typeName` names the case type. */
export function caseFacts(c: CourtCase, kind: CaseKind, asOf: string | null, typeName: string): string[] {
  const facts: string[] = [];
  const received = longDate(c.received);
  const hearing = longDate(c.hearing);
  if (kind === "decided") {
    const { means } = caseEnding(c);
    if (means) facts.push(means);
    if (c.eoirWords) facts.push(`EOIR's own words for the decision: "${c.eoirWords}".`);
    const took = c.received && c.decided ? daysBetween(c.received, c.decided) : null;
    if (received) facts.push(`The court received the case on ${received}${took !== null && took >= 0 ? `, ${daysWords(took)} before the decision` : ""}.`);
    if (!c.hearing || !c.decided) facts.push("No hearing day is recorded.");
    else if (c.hearing === c.decided) facts.push("The last hearing was the day of the decision.");
    else if (c.hearing < c.decided) facts.push(`The last hearing was on ${hearing}.`);
    else facts.push(`EOIR's file still shows a hearing on ${hearing}, after the decision.`);
    facts.push(c.represented ? "The person had a representative on file by the decision." : "No representative was on file by the decision.");
  } else {
    const waited = c.received && asOf ? daysBetween(c.received, asOf) : null;
    if (received) facts.push(`The court received the case on ${received}${waited !== null && waited >= 0 ? `, ${daysWords(waited)} before EOIR's file was dated` : ""}.`);
    if (!hearing) facts.push("No hearing day is recorded.");
    else if (hearingAhead(c, asOf)) facts.push(`On ${longDate(asOf)}, the day of EOIR's file, the next hearing was set for ${hearing}.`);
    else facts.push(`The last hearing day recorded is ${hearing}, with none set after it.`);
    facts.push(c.represented ? "The person has a representative on file." : "No representative is on file.");
  }
  if (CUSTODY[c.custody]) facts.push(CUSTODY[c.custody]!);
  if (c.case_type) facts.push(`Case type: ${typeName}.`);
  return facts;
}

/** A column's name over a list, and in its sort. */
export function caseColumnLabel(column: CaseColumn, kind: CaseKind): string {
  if (column === "decided") return "Decided";
  if (column === "hearing") return kind === "decided" ? "Last hearing set" : "Hearing";
  if (column === "received") return "Received";
  if (column === "represented") return "Represented";
  return COURT_DIM_LABEL[column];
}

/** The Download CSV's columns: every day as YYYY-MM-DD, and each coded value's code beside its name. */
export function caseCsv(kind: CaseKind, nameOf: (dim: NameDim, code: string) => string): Pick<CsvSpec<CourtCase>, "header" | "row"> {
  const named = (dim: NameDim) => ({ header: [`${COURT_DIM_LABEL[dim]} code`, COURT_DIM_LABEL[dim]], of: (c: CourtCase) => [c[dim], nameOf(dim, c[dim])] });
  const plain = (label: string, of: (c: CourtCase) => string | null) => ({ header: [label], of: (c: CourtCase) => [of(c)] });
  const yes = (v: boolean) => (v ? "yes" : "no");
  const columns = [
    ...(kind === "decided"
      ? [
          plain("Decided", (c) => c.decided),
          plain("Outcome", (c) => courtValueLabel("outcome", c.outcome ?? "none")),
          plain("In absentia", (c) => yes(c.absentia)),
          plain("Decision in EOIR's words", (c) => c.eoirWords),
        ]
      : []),
    plain(kind === "decided" ? caseColumnLabel("hearing", kind) : "Next or last hearing", (c) => c.hearing),
    ...(["court", "judge", "nationality"] as const).map(named),
    plain("Represented", (c) => yes(c.represented)),
    ...(["custody", "case_type"] as const).map(named),
    plain("Received", (c) => c.received),
  ];
  return { header: columns.flatMap((c) => c.header), row: (r) => columns.flatMap((c) => c.of(r)) };
}
