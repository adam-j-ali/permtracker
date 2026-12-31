import "server-only";

import {
  CLOSE_NAMES_MAX_DAYS,
  FOUND_MAX,
  boxFilled,
  askedAnything,
  closeNamesAmong,
  employerStem,
  finderWindow,
  isDayList,
  matchFound,
  typedWords,
  windowDays,
  type CloseName,
  type FinderAsk,
  type FinderProgram,
  type FoundCase,
} from "@/lib/caseFinder";
import { planCaseSearch } from "@/lib/caseSearchRequest";
import { FILINGS_FROM } from "@/lib/filingDay";
import { periodTotal, type FilingProgram } from "@/lib/filingsByDay";
import { INDEX_PROGRAMS, finderSearchQuery, fitsAsk, readFilters, readThroughIndex, type FinderFilters } from "@/lib/finderQuery";
import { softFail } from "@/lib/softRead";
import { formatWage, withWageNote } from "@/lib/wageFormat";

import { rows } from "./db/client";
import { getFiledInWindow, getWindowEmployers } from "./db/filedWindow";
import { filesThrough, leftOutByFiles } from "./db/filesThrough";
import { getFilingsByDay } from "./db/filingsByDay";
import { unifiedSearch, type UnifiedCase } from "./db/unifiedSearch";
import { searchCases, type Reader, type SearchRow } from "./search/engine";
import { EMPTY_QUERY, type SearchQuery } from "./search/query";
import { searchOn } from "./search/switch";
import { builtFor } from "./search/builtIndexes";
import { tablesFor } from "./search/plan";
import { withheldForBuiltIndexes } from "./search/withheldReady";
import { HIDDEN } from "./db/records";
import { longDate } from "@convex/lib/months";

/**
 * A case found from what a person knows about it: any of the employer's name, the job title and the law firm,
 * with or without the days it was filed between. One function for the site's finder (/api/find-case), the API
 * (/v1/cases), the MCP tool and the chat assistant, so each answers the same ask the same way.
 *
 * HOW AN ASK IS READ. Two ways, chosen by what an index can serve:
 *   - "window": dates a quarter apart or less. Every case filed in the window is read, narrowed in the database,
 *     and matched here by the finder's own rules, so a name fits by any of its words ("morgan" finds JP Morgan)
 *     and a law firm by any spelling that holds the typed words. A job title with no dates reads the newest
 *     quarter, and says so.
 *   - "index": an employer or a law firm with no dates, or with dates further apart. The case search's own
 *     indexes answer (src/lib/db/unifiedSearch.ts): an employer by the start of its name, a firm by the one page
 *     its words name, with the other firms they could mean offered beside it.
 * Either way a firm is in DOL's files alone, so an answer by firm holds decided cases only.
 * Dates alone further apart than a quarter (Dec 9 2026) are read through the case index the one search reads
 * (src/lib/search), newest filing first, for every kind of filing. A job title with dates further apart, and no name to
 * lead with, is refused with what to add.
 * A worksite state or city, decision days, a wage or an order, and any one seasonal program on its own (Dec 14 2026),
 * are read through that same case index, each alone or with every other box (src/lib/finderQuery.ts).
 *
 * A failed read throws; nothing here answers a failure with "none".
 */

export interface FindAnswer {
  program: FinderProgram;
  /** What was asked, as it was read: an empty string for a box left empty. The words an answer is described in. */
  asked: { employer: string; title: string; firm: string };
  /** How it was read (see above). */
  by: "window" | "index";
  /** The days read, or null when an index answered with no dates given. `assumed` is the newest quarter, nobody's dates. */
  window: { from: string; to: string; assumed: boolean } | null;
  /** The cases that fit, at most FOUND_MAX. */
  cases: FoundCase[];
  /** How many fit. With `capped`, at least this many. */
  matched: number;
  /** A window read with an employer typed: how many its name fits before a job title or firm narrows them. */
  ofEmployer: number | null;
  /** A read stopped at its limit, so a case can be missing. */
  capped: boolean;
  /** What DOL's record holds for the window, whatever was typed. Null when undated or unread. */
  period: { filed: number; decided: number; waiting: number } | null;
  /** With no employer fitting in a short window: the employers that did file in it under a close spelling. */
  close: CloseName[];
  /** The page a typed law firm's words named, with the other firms they could mean. */
  firm: { name: string; slug: string; alternatives: { name: string; slug: string }[] } | null;
  /** A firm was typed and names no page: the answer is empty, and says so. */
  firmUnknown: boolean;
  /** Only decided cases can be listed, because a firm was asked for. */
  decidedOnly: boolean;
  /** With a firm asked for: the newest decision in DOL's files, past which no case names its firm (filesThrough). */
  firmsThrough?: string | null;
  /** What the ask leaves out, in words (a worksite or a wage, which DOL gives only in its files). Absent when nothing. */
  notes?: string[];
}

export type FindRefusal = {
  ok: false;
  why: "nothing" | "bad-date" | "too-early" | "not-yet" | "too-long" | "bad-ask";
  message: string;
};

export const FIND_REFUSALS: Record<Exclude<FindRefusal["why"], "bad-ask">, string> = {
  nothing: "Give at least one of the employer's name, the job title, the law firm, a filing or decision date, the worksite's state or the wage.",
  "bad-date": "Dates must be real days, like 2026-01-30.",
  "too-early": `The filings listed start on ${longDate(FILINGS_FROM)}.`,
  "not-yet": "That day hasn't come yet.",
  "too-long": "A job title alone reads dates three months apart or less. Bring the dates closer, or add the employer's name or the law firm.",
};

const refuse = (why: Exclude<FindRefusal["why"], "bad-ask">): FindRefusal => ({ ok: false, why, message: FIND_REFUSALS[why] });

function wageText(wage: number | null, unit: string | null): string | null {
  const text = formatWage(wage, unit);
  if (!text) return null;
  return withWageNote(text, wage, unit);
}

const fromSearch = (c: UnifiedCase): FoundCase => ({
  caseNumber: c.caseNumber,
  status: (c.status || "UNKNOWN").trim().toUpperCase(),
  employer: (c.employerName ?? "").trim(),
  employerSlug: c.employerSlug,
  jobTitle: (c.jobTitle ?? "").trim(),
  final: c.isFinal,
  // Where a case is held isn't said here: a search's row comes from one half, and the other may hold it too.
  fileDate: null,
  decided: c.decidedOn,
  ...(!c.decidedOn && c.seenDecidedOn ? { seenDecided: c.seenDecidedOn } : {}),
  state: c.state,
  wage: wageText(c.wage, c.wageUnit),
  wageRequest: c.wageRequest ?? null,
  ...(c.namedBy ? { namedBy: c.namedBy } : {}),
  filedOn: c.filedOn ?? "",
  firm: c.firmName,
});

/** The case index read through the site's client (its own database; a name withheld at its owner's request masked). */
const readIndex: Reader = (sql, args, _table, { withinMs } = {}) => rows(sql, args, withinMs ? { deadlineMs: withinMs } : {});

/** A case of the index as a finder's row. */
const fromIndex = (r: SearchRow): FoundCase => ({
  caseNumber: r.case_number,
  status: (r.status || "UNKNOWN").trim().toUpperCase(),
  employer: (r.employer ?? "").trim(),
  employerSlug: r.employer_slug,
  jobTitle: (r.job_title ?? "").trim(),
  final: Number(r.is_final) === 1,
  fileDate: null,
  // The index holds one day and says which kind it is: DOL's own, or the day our check first saw the decision.
  decided: Number(r.decided_seen) === 1 ? null : r.decided_on,
  ...(Number(r.decided_seen) === 1 && r.decided_on ? { seenDecided: r.decided_on } : {}),
  state: r.state,
  wage: wageText(r.wage === null || r.wage === undefined ? null : Number(r.wage), r.wage_unit ?? null),
  filedOn: r.filed_on ?? "",
  firm: r.firm,
});

/**
 * Every case of a kind filed between two days, newest first, through the case index (src/lib/search): its filing-date
 * walk answers any span in a page, where reading a window whole stops at a quarter (WINDOW_MAX_DAYS). At most
 * FOUND_MAX cases, with how many the range holds.
 */
async function byFilingDates(program: FilingProgram, from: string, to: string): Promise<{ cases: FoundCase[]; matched: number }> {
  const query: SearchQuery = { ...EMPTY_QUERY, programs: INDEX_PROGRAMS[program], filedFrom: from, filedTo: to, per: FOUND_MAX };
  const got = await searchCases(query, readIndex, await builtFor(tablesFor(query)));
  return { cases: got.rows.map(fromIndex), matched: got.total };
}

/**
 * An ask with a filter the day lists don't carry (a worksite, a decision day, a wage, an order), or for one seasonal
 * program alone, read through the case index (src/lib/finderQuery.ts): any field alone or with the rest, over any
 * dates, its rows held to each box by the finder's own rules. The index is the search's, so with it switched off the
 * read fails, never answering "none".
 */
async function byIndexFilters(
  program: FinderProgram,
  ask: FinderAsk,
  f: FinderFilters,
  filed: { from: string; to: string } | null,
  base: Pick<FindAnswer, "program" | "asked" | "close" | "firm" | "firmUnknown">,
): Promise<FindAnswer> {
  if (!searchOn()) throw new Error("the case index is switched off, so a filtered ask can't be read");
  // The search's own protections: withheld names out of every row and count, and a sort whose index isn't built kept
  // in the default order (src/app/api/search/route.ts reads the case index the same way).
  const query = { ...finderSearchQuery(program, ask, f, filed), withheld: await withheldForBuiltIndexes(HIDDEN) };
  const [got, leftOut] = await Promise.all([
    builtFor(tablesFor(query)).then((built) => searchCases(query, readIndex, built)),
    leftOutByFiles({ ...query, city: f.city ?? undefined }),
  ]);
  const notes = [...got.refused, ...(leftOut ? [leftOut] : [])];
  const fits = got.rows.filter((r) => fitsAsk(r, ask, f.city)).map(fromIndex);
  // The day counts are kept for the day lists' kinds; one seasonal program's share of them isn't.
  const period = filed && isDayList(program) ? await periodOf(program, filed.from, filed.to) : null;
  return {
    ...base,
    by: "index",
    window: filed ? { ...filed, assumed: false } : null,
    cases: fits,
    matched: fits.length,
    ofEmployer: null,
    // The read stopped at its page: a case past it can fit too.
    capped: got.total > got.rows.length,
    period,
    decidedOnly: boxFilled(ask.firm),
    ...(notes.length ? { notes } : {}),
  };
}

/** What DOL's record holds for a window, from the stored day counts. Left out when they can't be read. */
async function periodOf(program: FilingProgram, from: string, to: string): Promise<FindAnswer["period"]> {
  const doc = await getFilingsByDay().catch(softFail("findCase.getFilingsByDay", null));
  if (!doc) return null;
  const t = periodTotal(doc.programs[program].days, from, to);
  return { filed: t.filed, decided: Math.max(0, t.filed - t.waiting), waiting: t.waiting };
}

export async function findCase(kind: FinderProgram, ask: FinderAsk, today: string): Promise<{ ok: true; answer: FindAnswer } | FindRefusal> {
  const got = await read(kind, ask, today);
  return got.ok && got.answer.decidedOnly ? { ok: true, answer: { ...got.answer, firmsThrough: await filesThrough(kind) } } : got;
}

async function read(kind: FinderProgram, ask: FinderAsk, today: string): Promise<{ ok: true; answer: FindAnswer } | FindRefusal> {
  if (!askedAnything(ask)) return refuse("nothing");
  const filtered = readFilters(ask, today);
  if (!filtered.ok) return { ok: false, why: "bad-ask", message: filtered.message };
  const w = finderWindow(ask, today, FILINGS_FROM);
  if (!w.ok && w.why !== "too-long") return refuse(w.why);
  const byName = boxFilled(ask.employer);
  const byFirm = boxFilled(ask.firm);
  const dated = ask.from.trim() !== "" || ask.to.trim() !== "";
  const asked = {
    employer: byName ? ask.employer.trim() : "",
    title: boxFilled(ask.title) ? ask.title.trim() : "",
    firm: byFirm ? ask.firm.trim() : "",
  };
  // A worksite, a decision day, a wage, an order, or one seasonal program alone: the case index, over any dates.
  if (readThroughIndex(kind, filtered.filters) || !isDayList(kind)) {
    const filed = dated && (w.ok || w.why === "too-long") ? { from: w.from, to: w.to } : null;
    const indexBase = { program: kind, asked, close: [] as CloseName[], firm: null, firmUnknown: false };
    return { ok: true, answer: await byIndexFilters(kind, ask, filtered.filters, filed, indexBase) };
  }
  const program: FilingProgram = kind;
  const base = { program, asked, close: [] as CloseName[], firm: null, firmUnknown: false };

  // A name with no dates, or with dates too far apart for one read: the case search's indexes.
  if ((byFirm || byName) && (!dated || !w.ok)) {
    const from = w.ok ? (dated ? w.from : "") : w.from;
    const to = w.ok ? (dated ? w.to : "") : w.to;
    const p = new URLSearchParams({ programs: program, limit: String(FOUND_MAX + 1), order: "filed-desc" });
    if (byName) p.set("q", ask.employer.trim());
    if (byFirm) p.set("firm", ask.firm.trim());
    if (boxFilled(ask.title)) p.set("title", ask.title.trim());
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    const plan = await planCaseSearch(p);
    if (plan.kind === "bad") return { ok: false, why: "bad-ask", message: plan.message };
    const window = dated ? { from, to, assumed: false } : null;
    const period = window ? await periodOf(program, from, to) : null;
    const named = plan.resolved.firm;
    // Another firm is offered by its name, so one spelled exactly as typed would only ask the same question again.
    const others = named?.alternatives.filter((a) => a.name.toLowerCase() !== asked.firm.toLowerCase()).map((a) => ({ name: a.name, slug: a.slug }));
    const firm = named ? { name: named.name, slug: named.slug, alternatives: others ?? [] } : null;
    if (plan.kind !== "search") {
      // The firm's words name no page, or a name is withheld at its owner's request: nothing fits, said as that.
      return {
        ok: true,
        answer: { ...base, by: "index", window, cases: [], matched: 0, ofEmployer: null, capped: false, period, firm, firmUnknown: plan.kind === "noMatch" && plan.field === "firm", decidedOnly: byFirm },
      };
    }
    const found = await unifiedSearch(plan.args);
    const cases = found.rows.map(fromSearch);
    return {
      ok: true,
      answer: {
        ...base,
        by: "index",
        window,
        cases: cases.slice(0, FOUND_MAX),
        matched: Math.min(cases.length, FOUND_MAX),
        ofEmployer: null,
        capped: cases.length > FOUND_MAX || found.truncated || found.capped,
        period,
        firm,
        decidedOnly: byFirm,
      },
    };
  }

  // Dates alone, further apart than one window read (Dec 9 2026: a date alone finds cases for every program, whatever
  // the span): the case index's filing-date walk answers any range, newest first, and says how many it holds.
  if (!w.ok && !boxFilled(ask.title) && searchOn()) {
    const found = await byFilingDates(program, w.from, w.to);
    return {
      ok: true,
      answer: {
        ...base,
        by: "index",
        window: { from: w.from, to: w.to, assumed: false },
        cases: found.cases,
        matched: found.matched,
        ofEmployer: null,
        capped: found.matched > found.cases.length,
        period: await periodOf(program, w.from, w.to),
        decidedOnly: false,
      },
    };
  }
  // Everything else is read from the window itself. Dates too far apart have no name here to lead with.
  if (!w.ok) return refuse("too-long");
  const { cases: filed, capped } = await getFiledInWindow(program, w.from, w.to, {
    employerStem: byName ? employerStem(ask.employer) : "",
    // With an employer typed, its name narrows the read and the job title is matched here: the answer says how many
    // cases the employer has before the title narrows them, and a read cut by the title couldn't count those.
    titleWords: byName ? [] : typedWords(asked.title),
    firmWords: typedWords(asked.firm),
  });
  const ofName = byName ? matchFound(filed, { employer: ask.employer, title: "", firm: asked.firm }) : null;
  const fits = matchFound(filed, { employer: ask.employer, title: asked.title, firm: asked.firm });
  // No employer fits in a short window: the names that did file in it, spelled closest.
  const close =
    byName && ofName !== null && ofName.length === 0 && windowDays(w.from, w.to) <= CLOSE_NAMES_MAX_DAYS
      ? closeNamesAmong(await getWindowEmployers(program, w.from, w.to), ask.employer)
      : [];
  return {
    ok: true,
    answer: {
      ...base,
      by: "window",
      window: { from: w.from, to: w.to, assumed: w.assumed },
      cases: fits.slice(0, FOUND_MAX),
      matched: fits.length,
      ofEmployer: ofName ? ofName.length : null,
      capped: capped || fits.length > FOUND_MAX,
      period: await periodOf(program, w.from, w.to),
      close,
      decidedOnly: byFirm,
    },
  };
}
