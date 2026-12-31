/**
 * Where a line typed into the homepage's one box goes (U1, Dec 2026): GET /find?q= answers with this page.
 *
 * In order: a pasted list of two or more DOL case numbers is the full search of exactly those cases (Dec 2 2026), read
 * whole before the line is cut to the words' cap; one number pasted more than once opens its record. A DOL case
 * number or a USCIS receipt opens its record. A receipt cut to 7 to 12 characters opens its range of receipts; any
 * other number cut short opens the page that says what one looks like. A US consulate, by its city or its country, opens
 * its page, a country with several opens their list ("Mumbai", "US embassy in Mongolia", "India"), and a country
 * beside "visa wait" opens its wait page; a country that's
 * also a state ("Georgia") or a city that's also a USCIS office ("San Jose") needs the word. Then the names, before any filter, so "Texas Instruments" is the employer and never Texas: the
 * words that are an employer's or a law firm's name, its legal ending aside, open its page, and so do words that a
 * single name holds nearly all the filings of ("Fragomen"). A name several fit, a typo and anything else go to the
 * full search, with the words that name a state, a time, a program or an outcome read as those filters; the search
 * lists the names close to its words, a typo's "did you mean" among them. An immigration court or judge named as one
 * ("annandale immigration court", "judge diao") opens its page, and so does a judge's whole name. A question ("how long does the I-485 take?")
 * opens the page that answers it (questions.ts). A name typed with filters ("Texas
 * Instruments 2025") is the search narrowed to that name.
 *
 * Pure but for `reads`, which the route fills from the database (src/lib/db/findNames.ts) and the tests by hand.
 */
import { postsHref, postsNamed } from "@/lib/consular/postNamed";
import { programKey } from "@/lib/entitySlug";
import { caseSearchHref, CASE_SEARCH_PATH } from "@/lib/caseSearchPlan";
import { looksLikeReceipt, readPartialReceipt } from "@/lib/uscis/receipt";
import { receiptRangeOf } from "./receiptRange";
import { softFail } from "@/lib/softRead";
import { targetFor } from "./address";
import { SEARCH_TEXT_MAX, SEARCH_TEXT_MIN } from "./limits";
import { NAMES_MAX, namesIn } from "./nameList";
import { batchParam, NUMBERS_TEXT_MAX, readNumbers } from "./numbers";
import { MATCH, matchScore } from "./paletteRank";
import { LEFT_SHOWN, searchToParams, type SearchQuery } from "./query";
import { questionFor, readsAsQuestion } from "./questions";
import { shapedPage } from "./shapedPage";
import { QUESTION_OPENS, salaryAsked, type SalaryAsk } from "./salaryAsked";
import { SALARY_PATH, salaryHref } from "@/lib/h1bSalaryPick";
import { readCourtLine, theCourtPage, type CourtPage } from "./courtPages";
import { staticIndex, type SiteIndexEntry } from "./siteIndex";
import { understand } from "./understand";
import { socAsked, titleAsked } from "./socAsked";
import { readQuery } from "@/lib/universalQuery";
import { easternDay } from "@convex/lib/time";

/** A line that opens as a question, or says so with a mark. */
const asks = (line: string) => line.includes("?") || QUESTION_OPENS.test(line);

/** The longest line read: the search's own cap, applied before anything walks the words. */
export const FIND_TEXT_MAX = SEARCH_TEXT_MAX;

export { FIND_PATH } from "./address";

/** An employer or a law firm whose name holds the typed words. */
export interface FindName {
  kind: "employer" | "attorney";
  name: string;
  slug: string;
  /** Filings behind its page. */
  cases: number;
}

export interface FindReads {
  /** Employers and law firms whose names hold the words, busiest first. */
  names(text: string): Promise<FindName[]>;
  /** Filings under the words as a job title; 0 when they're none. */
  jobFilings(text: string): Promise<number>;
  /** The job title page for a title ("software engineer"), as { title, href }, or null without one. */
  titlePage(title: string): Promise<{ title: string; href: string } | null>;
  /** The occupation code (its SOC group) employers filed a job title under most on LCAs, or null. */
  jobCode(title: string): Promise<string | null>;
  /** The immigration courts and judges with a page. */
  courtPages(): Promise<CourtPage[]>;
}

export type FindReason = "empty" | "batch" | "names" | "record" | "number" | "page" | "question" | "name" | "consulate" | "court" | "name-search" | "search" | "day";

export interface FindAnswer {
  href: string;
  /** Why it goes there, for the tests and the route's log. */
  reason: FindReason;
}

/** A name opens its page when it holds at least this share of the filings of every name holding the words. */
export const ONE_NAME_SHARE = 0.8;

const PAGE_BASE: Record<FindName["kind"], string> = { employer: "/perm-employers", attorney: "/perm-attorneys" };

const byCases = (a: FindName, b: FindName) => b.cases - a.cases;

/**
 * The site's own pages, by the palette's scoring (paletteRank.ts): its name or a question it answers. Before the names
 * a page must be named exactly or in the words' order (4 or more); after them, every word at a word's start does (3).
 * It must also be clearly ahead of the next page: an exact name over any other kind, else by PAGE_MARGIN. Dec 6 2026:
 * "visa bulletin", "nvc" and "self petition" went to the case search, and "ds-260" opened the case lookup as a number.
 */
const PAGE_FIRST = 4;
const PAGE_AFTER_NAMES = 3;
const PAGE_MARGIN = 0.3;

let pageIndex: readonly SiteIndexEntry[] | null = null;

/** The one page the line names at `floor` or better, or null. */
function thePage(line: string, floor: number): string | null {
  pageIndex ??= staticIndex();
  const best = new Map<string, number>();
  for (const e of pageIndex) {
    const score = matchScore(line, { name: e.label, aliases: e.aliases, keywords: e.keywords });
    if (score > (best.get(e.href) ?? 0)) best.set(e.href, score);
  }
  const [first, second] = [...best.entries()].sort((a, b) => b[1] - a[1]);
  if (!first || first[1] < floor) return null;
  const next = second?.[1] ?? 0;
  const clear = first[1] >= MATCH.exact ? next < MATCH.exact : first[1] - next >= PAGE_MARGIN;
  return clear ? first[0] : null;
}

/** Two letters or more, and more letters than digits: words, not a number. The case page's own test. */
function wordsMoreThanDigits(text: string): boolean {
  const letters = (text.match(/[A-Za-z]/g) ?? []).length;
  const digits = (text.match(/\d/g) ?? []).length;
  return letters >= 2 && letters > digits;
}

/**
 * The one name the words mean, or null. Of the names holding the words as whole words:
 * - the name the words are, its legal ending aside ("Microsoft" is MICROSOFT CORPORATION), unless a name at least
 *   twice as busy also holds them (the 53 filings under a bare "Fragomen" beside the firm's 55,719, read Dec 2 2026)
 *   or another name the words are is about as busy (a firm and an employer of one name);
 * - else the one holding nearly all their filings ("Fragomen"), for words that aren't only filters ("texas" is a
 *   state unless a name is exactly "Texas").
 * A job title busier than the name is the job ("Software Engineer").
 */
function theName(text: string, hits: readonly FindName[], jobFilings: number): FindName | null {
  const key = programKey(text);
  if (key.length < SEARCH_TEXT_MIN) return null;
  const fits = hits.filter((h) => ` ${programKey(h.name)} `.includes(` ${key} `)).sort(byCases);
  const busiest = fits[0];
  if (!busiest || busiest.cases <= 0) return null;
  let found: FindName | null = null;
  const [exact, nextExact] = fits.filter((h) => programKey(h.name) === key);
  if (exact && exact.cases * 2 >= busiest.cases && !(nextExact && exact.cases < 2 * nextExact.cases)) found = exact;
  if (!found) {
    const read = understand(text);
    if (read.kind === "search" && !read.query.text) return null;
    const total = fits.reduce((n, h) => n + h.cases, 0);
    if (busiest.cases >= ONE_NAME_SHARE * total) found = busiest;
  }
  return found && jobFilings <= found.cases ? found : null;
}

/** The full search's address for a query; the bare page when nothing is in it. */
function searchHref(q: SearchQuery): string {
  const params = searchToParams(q).toString();
  return params ? `${CASE_SEARCH_PATH}?${params}` : CASE_SEARCH_PATH;
}

/** Names read at once: each is a few reads of the name index. */
const NAMES_AT_ONCE = 4;

/**
 * A pasted list of employer names: the search of exactly those employers, each name that isn't one employer carried
 * along for the search to name. Null when the text isn't a list or none of it is an employer, and it's read as words.
 */
async function namesTarget(raw: string, reads: FindReads): Promise<FindAnswer | null> {
  const names = namesIn(raw.slice(0, NUMBERS_TEXT_MAX));
  if (!names) return null;
  const asked = names.slice(0, NAMES_MAX);
  const slugs: string[] = [];
  const left = names.slice(NAMES_MAX);
  for (let i = 0; i < asked.length; i += NAMES_AT_ONCE) {
    const some = asked.slice(i, i + NAMES_AT_ONCE);
    const hits = await Promise.all(some.map((n) => (n.length > SEARCH_TEXT_MAX ? Promise.resolve([]) : reads.names(n))));
    some.forEach((name, j) => {
      const one = theName(name, hits[j]!.filter((h) => h.kind === "employer"), 0);
      if (!one) left.push(name);
      else if (!slugs.includes(one.slug)) slugs.push(one.slug);
    });
  }
  if (slugs.length === 0) return null;
  const params = new URLSearchParams({ employer: slugs.join(",") });
  for (const name of left) params.append("left", name.slice(0, LEFT_SHOWN));
  return { href: `${CASE_SEARCH_PATH}?${params}`, reason: "names" };
}

/**
 * A line asking what an employer or a job pays on an H-1B (salaryAsked.ts): the lookup with the first split whose
 * job is a title and whose employer is one name; an employer alone opens its page's list of jobs, or with a state the
 * lookup, which says its figures cover every state. Null when no split fits, and the line is read as any other.
 */
async function salaryTarget({ splits, state }: SalaryAsk, reads: FindReads): Promise<FindAnswer | null> {
  if (splits.length === 0) return { href: state ? salaryHref({ state }) : SALARY_PATH, reason: "page" };
  for (const { employer, job } of splits) {
    const soc = job ? await reads.jobCode(job).catch(softFail("find.jobCode", null)) : null;
    if (job && !soc) continue;
    if (!employer) return { href: salaryHref({ soc, state }), reason: "page" };
    if (employer.length < SEARCH_TEXT_MIN) continue;
    const [hits, asJob] = await Promise.all([
      reads.names(employer).catch(softFail("find.names", [] as FindName[])),
      reads.jobFilings(employer).catch(softFail("find.jobFilings", 0)),
    ]);
    const one = theName(employer, hits.filter((h) => h.kind === "employer"), asJob);
    if (!one) continue;
    return { href: soc || state ? salaryHref({ employer: one.slug, soc, state }) : `${PAGE_BASE.employer}/${one.slug}#h1b-jobs`, reason: "name" };
  }
  return null;
}

/**
 * Where `raw` goes. `master` says whether /case-search draws the master search (src/lib/search/switch.ts); while it
 * doesn't, a search goes as the earlier search's words, exactly as the homepage's box sent them before.
 */
export async function findTarget(raw: string, reads: FindReads, { master }: { master: boolean }): Promise<FindAnswer> {
  // A list of case numbers, read up to its own cap (numbers.ts NUMBERS_TEXT_MAX, cut before anything walks it): the
  // search of exactly those cases, its receipts and mistyped numbers carried along for the search to name. The earlier
  // search has no list, so while the master search is off a list goes as words, as before.
  const batch = master ? batchParam(raw) : null;
  if (batch) return { href: `${CASE_SEARCH_PATH}?${new URLSearchParams({ numbers: batch })}`, reason: "batch" };
  // One number and nothing else, pasted twice or more: its record, never a "not the shape of a number" page.
  const pasted = readNumbers(raw);
  if (pasted.numbers.length === 1 && !pasted.receipts.length && !pasted.unread.length) {
    const once = targetFor(pasted.numbers[0]!);
    if (once) return { href: once, reason: "record" };
  }
  const several = master ? await namesTarget(raw, reads) : null;
  if (several) return several;
  // The cap first: everything after it walks the string.
  const line = raw.slice(0, FIND_TEXT_MAX * 2).replace(/\s+/g, " ").trim().slice(0, FIND_TEXT_MAX).trim();
  if (!line) return { href: CASE_SEARCH_PATH, reason: "empty" };

  const record = targetFor(line);
  if (record) return { href: record, reason: "record" };
  // An occupation code, or a job's: before the number rules, which would read "15-1252" as half a case number.
  const title = titleAsked(line);
  const titled = title ? await reads.titlePage(title).catch(softFail("find.titlePage", null)) : null;
  const soc = socAsked(line, titled ? [titled] : []);
  if (soc) return { href: soc.href, reason: "page" };
  // A day alone, however it's written: that day's filings.
  const dated = readQuery(line, easternDay());
  if (dated.kind === "date" && dated.href) return { href: dated.href, reason: "day" };
  // A line that names one page by its shape (a month's bulletin, a form's tracker, a country's visa wait), before the
  // number rules, which would read "eta 9089" as a receipt cut short.
  // A question is answered further down, by the page that answers it, whatever page its words are shaped like.
  const shaped = asks(line) ? null : shapedPage(line);
  if (shaped) return { href: shaped.href, reason: "page" };
  const pay = salaryAsked(line);
  const salary = pay ? await salaryTarget(pay, reads) : null;
  if (salary) return salary;
  // A receipt cut short: 7 to 12 characters open their range of receipts (every number in it the sample checked, with
  // its status), the same page the receipt blocks box opens; any other partial receipt goes to the lookup, whose page
  // says what the whole one looks like.
  const range = receiptRangeOf(line);
  if (range) return { href: `/uscis-receipt-blocks/${range}`, reason: "number" };
  // A receipt with one usual slip (a zero for the letter O, an I for a one) goes to the lookup too, never a PERM case
  // page: its form fills in what was typed and offers the fixed number.
  if (looksLikeReceipt(line) || readPartialReceipt(line).suggestion) {
    return { href: `/uscis-case-status?receipt=${encodeURIComponent(line)}`, reason: "number" };
  }
  // The whole line is a consulate's city or a country, before a page or a name that only starts with the word ("India"
  // opened Indianapolis's field office, and "Mumbai" a restaurant).
  const consulates = postsNamed(line);
  if (consulates?.whole) return { href: postsHref(consulates), reason: "consulate" };
  // A page named exactly or in order, when words are left once a state, a time, a program and an outcome are read
  // ("texas" alone is the state; "h1b" alone the program's search). A form's name ("DS-260") is its page, never a number.
  const whole = understand(line);
  const wordsLeft = whole.kind === "search" && Boolean(whole.query.text);
  const named = wordsLeft ? thePage(line, PAGE_FIRST) : null;
  if (named) return { href: named, reason: "page" };
  // A line that reads as a question goes to the page that answers it, before any name: no employer is called
  // "how long does the I-485 take".
  if (readsAsQuestion(line)) {
    const asked = questionFor(line);
    if (asked) return { href: asked.page, reason: "question" };
  }
  // A consulate named inside a line about one ("mumbai consulate interview dates").
  if (consulates) return { href: postsHref(consulates), reason: "consulate" };
  // "Annandale immigration court", "judge Diao": the line says which kind it means, so no employer is meant.
  const courtPage = async () => theCourtPage(line, await reads.courtPages().catch(softFail("find.courtPages", [] as CourtPage[])));
  if (readCourtLine(line).kind) {
    const court = await courtPage();
    if (court) return { href: court.href, reason: "court" };
  }
  const plain = understand(line, { states: false });
  // Never a record here: targetFor reads numbers and receipts by the same rule.
  if (plain.kind !== "search") return { href: CASE_SEARCH_PATH, reason: "search" };
  if (!wordsMoreThanDigits(line) && plain.taken.length === 0 && /\d/.test(line)) {
    return { href: `/perm-case-status?case=${encodeURIComponent(line)}`, reason: "number" };
  }

  // The names, read on the words with the times, programs and outcomes taken out and any state left in.
  const words = plain.query.text;
  if (words && words.length >= SEARCH_TEXT_MIN) {
    const [hits, jobs] = await Promise.all([
      // Names that can't be read leave the words to the search, which reads them itself; the failure is recorded.
      reads.names(words).catch(softFail("find.names", [] as FindName[])),
      reads.jobFilings(words).catch(softFail("find.jobFilings", 0)),
    ]);
    const one = theName(words, hits, jobs);
    if (one) {
      if (plain.taken.length === 0) return { href: `${PAGE_BASE[one.kind]}/${one.slug}`, reason: "name" };
      const narrowed: SearchQuery = {
        ...plain.query,
        text: null,
        employers: one.kind === "employer" ? [one.slug] : [],
        firms: one.kind === "attorney" ? [one.slug] : [],
      };
      return { href: master ? searchHref(narrowed) : caseSearchHref({ q: line }), reason: "name-search" };
    }
  }

  // A judge's whole name, once no employer or law firm took it.
  if (words && words.includes(" ") && plain.taken.length === 0) {
    const judge = await courtPage();
    if (judge) return { href: judge.href, reason: "court" };
  }

  // The same question in a few words ("premium refund"), once no name took it.
  const asked = questionFor(line);
  if (asked) return { href: asked.page, reason: "question" };

  // A page every word of the line points to, once no name took it.
  const pointed = wordsLeft ? thePage(line, PAGE_AFTER_NAMES) : null;
  if (pointed) return { href: pointed, reason: "page" };

  if (!master) return { href: caseSearchHref({ q: line }), reason: "search" };
  const full = whole;
  return { href: full.kind === "search" ? searchHref(full.query) : CASE_SEARCH_PATH, reason: "search" };
}
