/**
 * The Telegram bot's lookups, worded on the site (/api/telegram-lookup reads the figures, Convex sends the answer:
 * convex/lib/telegramLookup.ts): which place a chat's words name, and that place's figures in the words its page
 * prints them in.
 *
 * - /office: a USCIS office's I-485 times, as /i485-by-field-office/<office> leads with them: USCIS's posted time
 *   for every field office (and this office's own family-based one), else what people here report, else USCIS's own
 *   count of the office's pile. A form's name in place of the office ("/office I-130") answers with the time USCIS
 *   posts for that form, as /uscis-processing-times/<form> shows it.
 * - /nvc: where the National Visa Center is this week, as /nvc-processing-times says it (NvcNow).
 * - /consulate: the month NVC is scheduling at one consulate in each category, as /consular-posts/<post> shows it,
 *   with the caution its page puts beside it.
 *
 * Names are matched forgivingly through the site's one fuzzy matcher (convex/lib/fuzzy.ts): an office's code, its
 * city, its state, its initials ("TSC"), a consulate's country, and a typo or two. A name that is exactly one place
 * answers with it; one clearly closest is answered too; several as close are offered to choose from.
 *
 * Plain module: the unit project tests it.
 */

import { FUZZY_MATCH_MIN, normalizeText, rankFuzzy } from "@convex/lib/fuzzy";
import { formatInt, lowerFirst } from "@convex/lib/format";
import { longDate, monthYear } from "@convex/lib/months";
import { FILED_WITH } from "@/lib/i485FiledWith";
import { outlookSet, outlookView } from "@/lib/monthAhead";
import type { OpenOddsDoc } from "@/lib/openOdds";
import type { LookupAnswer, LookupChoices, LookupFound } from "@convex/lib/telegramLookup";
import { CONSULAR_PAUSE, pauseActive, SEVENTY_FIVE, type ConsularPause } from "@/lib/consular/facts";
import { k1Months } from "@/lib/consular/niv";
import { workPostHeading } from "@/lib/consular/describe";
import { POST_COUNTRY } from "@/lib/consular/postCountries";
import { countriesOf } from "@/lib/consular/postNamed";
import { postStatusOf } from "@/lib/consular/postStatus";
import { changeWords, yearOnYear, type SeventyFiveMonth } from "@/lib/consular/seventyFive";
import { behindLabel, IV_CATEGORY_LABEL, type IvCategory, type IvCell } from "@/lib/consular/scheduling";
import { formMonthPage, isReached } from "@convex/lib/monthAlerts";
import { formReached, longWaits, type SampleMonthsDoc } from "@convex/lib/sampleMonths";
import { officePace } from "@/lib/i130Moved";
import { longWaitsAnswer } from "@/lib/longWaits";
import { movesSentence, postedMoves, type PostedPair } from "@/lib/postedMoves";
import { weekPair, weekSentence, type TwoWeeksDoc } from "@/lib/uscisWeeks";
import { officeFormHere, type OfficeFormRows } from "@/lib/officeFormCounts";
import { windowText, type PlaceSummary, type ReportedSummary } from "@/lib/reportedSummary";
import { TRAVEL_BAN, travelBanCountryNamed } from "@/lib/travelBan";
import type { UscisFigure } from "@/lib/uscisFigures";
import { fyLabel, topGrounds, type RefusalRow } from "@/lib/visaRefusals";
import { formatAsOf } from "@/lib/dolFormat";
import { keyRow, postedAtOffices, postedCategoryWords, postedLead } from "@/lib/postedOffices";
import { i140Figures, i140ReadIsNewer, isCurrent, leadRowsWords, postedByCategory, waitPapers, type UscisPosted } from "@/lib/uscisPosted";
import { FORM_PAGES, type FormPage } from "@/lib/uscisForms";
import { buildFormMonthShare, formMonthRow, mixNote, monthPartLine } from "@/lib/uscisMonthShare";
import { monthsPhrase, officeYear, quarterMonths, type OfficeQuarter } from "@/lib/uscisQuarterlyShape";
import { isCenter, officePlace, theOffice, USCIS_OFFICES, type UscisOffice } from "@/lib/uscisOffices";
import { formatDays } from "@/lib/format";

// ---------------------------------------------------------------------------------------------------------------------
// Which place the words name
// ---------------------------------------------------------------------------------------------------------------------

/** Names offered to choose from at most; the rest are counted and the index page lists them. */
export const CHOICES_SHOWN = 6;
/** How far below the closest name another may score and still be offered beside it, rather than the closest alone. */
const CLOSE = 0.1;
/** Below the site's match floor, a name still close enough to ask "did you mean". */
const NEAR_MIN = 0.5;

/** Words that say what kind of place it is, never which one: "the Hartford field office", "US consulate in Mumbai". */
const KIND_WORDS = new Set([
  "the", "uscis", "field", "office", "offices", "fo", "consulate", "consulates", "embassy", "general", "us", "u", "s", "usa",
  "in", "at", "for", "american", "immigrant", "visa", "visas", "nvc",
]);

/** Another spelling of a word, read alike on both sides: "Saint Paul" is St. Paul, "Ft Myers" is Fort Myers. */
const SAME_WORD: Readonly<Record<string, string>> = { saint: "st", ft: "fort", mt: "mount" };

/** Text as the matcher reads it (normalizeText), each word in its one spelling. */
function tidy(s: string): string {
  return normalizeText(s)
    .split(" ")
    .map((w) => SAME_WORD[w] ?? w)
    .join(" ");
}

/** The words that name the place: the kind words taken out, unless that leaves nothing. */
function placeWords(asked: string): string {
  const all = tidy(asked);
  const kept = all.split(" ").filter((w) => w && !KIND_WORDS.has(w));
  return kept.length ? kept.join(" ") : all;
}

/** A name of several words by its first letters, as people shorten it: "TSC", "SF", "SLC". */
function initials(name: string): string | null {
  const words = tidy(name).split(" ").filter(Boolean);
  return words.length >= 2 ? words.map((w) => w[0]).join("") : null;
}

/**
 * One place the words may name. `names` are the place itself (its name, its name with its state or country, its
 * initials); `areas` hold several places (a state, a country). `code` is an office's three letters.
 */
export interface Place<T> {
  item: T;
  names: string[];
  areas: string[];
  code?: string;
}

export type Picked<T> =
  | { one: T }
  /** More than one place is named exactly ("Portland"), or several are as close as each other ("Los Angles"). */
  | { some: T[]; more: number; exact: boolean }
  | { none: true };

const some = <T>(items: T[], exact: boolean): Picked<T> => ({ some: items.slice(0, CHOICES_SHOWN), more: Math.max(0, items.length - CHOICES_SHOWN), exact });

/**
 * The place a chat's words name. In turn: an office's code as typed; the one place whose own name the words are;
 * the one place in the state or country they name; the closest name by the site's fuzzy matcher when no other is
 * nearly as close. Several places named exactly, or several about as close, are offered to choose from.
 */
export function pickPlace<T>(asked: string, places: readonly Place<T>[]): Picked<T> {
  const raw = asked.trim();
  if (/^[a-z]{3}$/i.test(raw)) {
    const coded = places.filter((p) => p.code === raw.toUpperCase());
    if (coded.length === 1) return { one: coded[0]!.item };
  }
  const words = placeWords(raw);
  if (!words) return { none: true };
  const named = places.filter((p) => p.names.some((t) => tidy(t) === words));
  if (named.length === 1) return { one: named[0]!.item };
  if (named.length > 1) return some(named.map((p) => p.item), true);
  // A state or a country, beside any place whose own name carries it as a word: "Nebraska" is Omaha's field office
  // and the Nebraska Service Center both.
  const inArea = places.filter((p) => p.areas.some((t) => tidy(t) === words));
  if (inArea.length > 0) {
    const alsoNamed = places.filter((p) => !inArea.includes(p) && p.names.some((t) => ` ${tidy(t)} `.includes(` ${words} `)));
    const all = [...inArea, ...alsoNamed].map((p) => p.item);
    return all.length === 1 ? { one: all[0]! } : some(all, true);
  }
  const every = (p: Place<T>) => [...p.names, ...p.areas].map(tidy);
  for (const min of [FUZZY_MATCH_MIN, NEAR_MIN]) {
    const ranked = rankFuzzy(words, places, every, { limit: places.length, min });
    const top = ranked[0];
    if (!top) continue;
    const close = ranked.filter((r) => r.score >= top.score - CLOSE).map((r) => r.item.item);
    // Only a match the site's floor passes is answered alone; under it, even one name is a question.
    if (close.length === 1 && min === FUZZY_MATCH_MIN) return { one: close[0]! };
    return some(close, false);
  }
  return { none: true };
}

/** Every USCIS office, as the words may name it. */
export function officePlaces(offices: readonly UscisOffice[] = USCIS_OFFICES): Place<UscisOffice>[] {
  return offices.map((o) => ({
    item: o,
    names: [o.name, ...(o.state ? [`${o.name} ${o.state}`] : []), ...[initials(o.name)].filter((x): x is string => x !== null)],
    areas: o.state ? [o.state] : [],
    code: o.code,
  }));
}

/** A consulate as the lookup reads it: the index's summary of a post (src/lib/db/consularPosts.ts). */
export interface ConsulateRow {
  key: string;
  slug: string;
  name: string;
  now: Record<IvCategory, IvCell> | null;
  issued: number | null;
  employment: number | null;
  /** Set on a consulate with work, student and visitor visas alone, which State's scheduling table never lists. */
  work?: boolean;
}

/** Every consulate, as the words may name it: its city, its key in State's tables, its country. */
export function consulatePlaces(posts: readonly ConsulateRow[]): Place<ConsulateRow>[] {
  return posts.map((p) => {
    const countries = countriesOf(p.slug);
    return {
      item: p,
      names: [p.name, p.key, ...countries.map((c) => `${p.name} ${c}`), ...[initials(p.name)].filter((x): x is string => x !== null)],
      areas: countries,
    };
  });
}

/** How a place is offered to choose from, in words its command reads back as exactly that place. */
export const officeChoice = (o: UscisOffice): string => officePlace(o);
export function consulateChoice(p: ConsulateRow): string {
  const country = countriesOf(p.slug)[0];
  return country ? `${p.name}, ${country}` : p.name;
}

/** The answer when the words name no one place. */
export function choicesAnswer<T>(
  picked: Exclude<Picked<T>, { one: T }>,
  asked: string,
  name: (item: T) => string,
  index: LookupChoices["index"],
): LookupChoices {
  if ("none" in picked) return { found: false, why: "none", asked, choices: [], more: 0, index };
  return { found: false, why: picked.exact ? "several" : "near", asked, choices: picked.some.map(name), more: picked.more, index };
}

// ---------------------------------------------------------------------------------------------------------------------
// A USCIS office
// ---------------------------------------------------------------------------------------------------------------------

/** USCIS posts one employment-based I-485 time for every field office together, under this office code. */
const ALL_FIELD_OFFICES = "FOD";
const EB_I485 = "131A";

export const OFFICE_INDEX = { label: "I-485 by field office", path: "/i485-by-field-office" } as const;

export interface OfficeReadings {
  /** USCIS's newest posted times (getUscisPosted). */
  posted: UscisPosted | null;
  /** This office's own family-based posted time, every posting, oldest first (getPostedHistory). */
  ownPosted: readonly [string, number][];
  /** What people reported here (getOfficeSummary); null when it couldn't be read or isn't built. */
  summary: PlaceSummary | null;
  /** USCIS's quarterly I-485 file, oldest quarter first (getI485OfficeQuarters). */
  quarters: readonly OfficeQuarter[];
  /** USCIS's quarterly citizenship (N-400) file for this office (getN400OfficeQuarters); null when it has none. */
  n400: OfficeFormRows | null;
  /** USCIS's quarterly I-130 file for this office (getI130OfficeQuarters); null when it has none. */
  i130?: OfficeFormRows | null;
}

/** An office's I-130s in one line: what it decided in USCIS's newest quarter against what it had waiting. */
function i130Line(o: UscisOffice, r: OfficeReadings): string | null {
  const here = r.i130 && !isCenter(o) ? officeFormHere(r.i130) : null;
  const pace = here ? officePace(here.now) : null;
  return here && pace
    ? `I-130s here: ${formatInt(pace.decided)} decided in ${quarterMonths(here.now.fy, here.now.quarter)}, and ${formatInt(pace.pending)} waiting at the end.`
    : null;
}

/** Citizenship here, in one line: USCIS's posted time at this office and the applications pending, what it prints. */
function estimateN400Line(o: UscisOffice, r: OfficeReadings): string | null {
  if (isCenter(o)) return null;
  const rows = r.posted?.newest.filter((x) => x.form === "N-400" && x.office === o.code && x.posted !== null) ?? [];
  const posted = (rows.find((x) => x.label === "Application for Naturalization") ?? rows[0])?.posted ?? null;
  const here = r.n400 ? officeFormHere(r.n400) : null;
  const pending = here?.now.pending ?? null;
  const parts = [
    posted !== null ? `USCIS posts ${monthsPhrase(posted)}` : null,
    pending !== null ? `${formatInt(pending)} applications were pending on ${longDate(here!.now.quarterEnd) ?? here!.now.quarterEnd}` : null,
  ].filter((x): x is string => x !== null);
  return parts.length ? `Citizenship (N-400) here: ${parts.join(", and ")}.` : null;
}

/**
 * An office's figures, in the order its page leads with them (the line under its heading): USCIS's posted time for
 * every field office, with this office's own family-based time when the same posting carries it; what people whose
 * I-485 was here report; USCIS's own count of its pile in the file's newest quarter. The first two that exist.
 */
export function officeAnswer(o: UscisOffice, r: OfficeReadings): LookupFound {
  const center = isCenter(o);
  const postedRow = !center && r.posted ? r.posted.newest.find((x) => x.form === "I-485" && x.subtype === EB_I485 && x.office === ALL_FIELD_OFFICES) : undefined;
  const postedMonths = postedRow?.posted ?? null;
  const ownNow = !center && r.ownPosted.length > 0 ? r.ownPosted[r.ownPosted.length - 1]! : null;
  const gc = r.summary?.steps.find((s) => s.id === "i485-gc" && s.median !== null) ?? null;
  const year = officeYear(r.quarters, o.code);
  const newest = r.quarters[r.quarters.length - 1];
  const now = year[year.length - 1];
  // The office's newest row has to be the file's newest quarter: an office USCIS stopped listing gets no count.
  const current = now && newest && now.fy === newest.fy && now.quarter === newest.quarter ? now : null;

  const lines: string[] = [];
  if (postedMonths !== null && r.posted) {
    const famHere = ownNow && ownNow[0] === r.posted.published ? ` and ${monthsPhrase(ownNow[1])} for family-based ones here` : "";
    lines.push(`USCIS posts ${monthsPhrase(postedMonths)} for employment-based I-485s at every field office${famHere}, as of ${longDate(r.posted.published) ?? r.posted.published}.`);
  }
  if (gc && gc.median !== null) {
    lines.push(`People whose I-485 was here report a median of ${formatDays(gc.median)} from filing to the green card, in ${windowText(gc.windowDays)}.`);
  }
  if (current && current.row.empPending !== null) {
    const approved = current.row.empApproved !== null ? ` It approved ${formatInt(current.row.empApproved)} in the three months before.` : "";
    lines.push(
      `The ${center ? o.name : `field office in ${officePlace(o)}`} held ${formatInt(current.row.empPending)} employment-based I-485s on ${longDate(current.quarterEnd) ?? current.quarterEnd}, by USCIS's own count.${approved}`,
    );
  }
  const answer = lines.length ? lines.slice(0, 2) : [`USCIS's newest files have no I-485 figure for ${theOffice(o)} yet.`];
  const met = r.summary?.steps.find((s) => s.id === "i485-interview" && s.median !== null) ?? null;
  // After the line on people here it says "those"; alone, it says whose cases they are.
  const interview =
    met && met.median !== null
      ? `${gc ? "Those who had an interview" : "People whose I-485 was here and who had an interview"} had it a median of ${formatDays(met.median)} after filing, in ${windowText(met.windowDays)}.`
      : null;
  const others = [interview, i130Line(o, r), estimateN400Line(o, r)].filter((x): x is string => x !== null);
  return {
    found: true,
    title: officePlace(o),
    lines: [...answer, ...others],
    link: { label: `I-485s at ${theOffice(o)}`, path: `${OFFICE_INDEX.path}/${o.slug}` },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// A form's posted time
// ---------------------------------------------------------------------------------------------------------------------

/** Categories listed at most: a message holds 8 lines, and the page lists every one. */
const CATEGORIES_SHOWN = 6;

const squash = (s: string) => s.toLowerCase().replace(/[\s-]+/g, "");

/** The form the words name, among those /uscis-processing-times has a page for ("I-130", "i130", "n 400"). */
export function formAsked(words: string): FormPage | null {
  const asked = squash(words);
  return FORM_PAGES.find((p) => squash(p.form) === asked) ?? null;
}

/** The student work permits people report, by their step in the reported cases' summary (its `side`). */
const STUDENT_STEPS = ["opt-regular", "opt-premium", "stem-regular", "stem-premium"] as const;

/** How long OPT and STEM OPT took for the people who reported theirs: a line each with enough cases for a figure. */
function studentLines(reported: ReportedSummary | null): string[] {
  return STUDENT_STEPS.flatMap((id) => {
    const f = reported?.side?.find((s) => s.id === id);
    return f && f.median !== null ? [`${f.label}: ${formatInt(f.median)} days in the middle, from ${formatInt(f.n)} people's own reports in ${windowText(f.windowDays)}.`] : [];
  });
}

/**
 * What changed lately for a form, in the sentences its page prints: the posting's moves, how many have waited over a
 * year, and this week's approvals against last week's. A part with nothing to say, or that couldn't be read, is left out.
 */
export function formLately(form: string, r: { pair: PostedPair | null; sample: SampleMonthsDoc | null; weeks: TwoWeeksDoc | null; reported?: ReportedSummary | null }): string[] {
  const day = (iso: string) => formatAsOf(iso) ?? iso;
  const moves = postedMoves(r.pair);
  const waits = r.sample ? longWaits(r.sample, form) : null;
  const week = weekPair(r.weeks, form);
  return [
    moves && moves.moved.length > 0 ? movesSentence(form, moves, day) : null,
    waits ? longWaitsAnswer(form, waits) : null,
    week && r.weeks ? weekSentence(week, day(r.weeks.to)) : null,
    ...(form === "I-765" ? studentLines(r.reported ?? null) : []),
  ].filter((x): x is string => x !== null);
}

/**
 * The time USCIS posts for one form, in the words and from the posting its page reads, with the day. A posting too old
 * to stand for "now" is never quoted, as the page leaves its section out.
 */
export function formTimeAnswer(page: FormPage, posted: UscisPosted, today: string, lately: readonly string[] = []): LookupFound {
  const found = (lines: string[]): LookupFound => ({
    found: true,
    title: `${page.form} processing time`,
    lines,
    link: { label: `${page.form} processing time`, path: `/uscis-processing-times/${page.slug}` },
  });
  // What changed lately goes under a current time only.
  const now = (lines: string[]): LookupFound => found([...lines, ...lately]);
  const day = (iso: string) => formatAsOf(iso) ?? iso;
  if (!isCurrent(posted, today)) {
    return found([`The newest USCIS posting we hold is from ${day(posted.published)}, too old to quote as today's ${page.form} time.`]);
  }
  const forms = [page.form, ...(page.alsoPosted ?? [])];
  if (page.postedOnly) {
    const line = postedLead(page.form, postedAtOffices(posted, forms), posted.published);
    return found([line ?? `USCIS posts no processing time for the ${page.form}.`]);
  }
  const read = page.form === "I-140" && i140ReadIsNewer(posted) ? i140Figures(posted, today) : null;
  const rows = read
    ? read.subtypes.map((s) => `${s.label} (${s.code}): ${monthsPhrase(s.months80)}`)
    : forms
        .flatMap((f) => postedByCategory(posted, f))
        .flatMap((c) => (postedCategoryWords(c) ? [`${c.label}: ${postedCategoryWords(c)}`] : []));
  if (rows.length === 0) return found([`USCIS posts no processing time for the ${page.form}.`]);
  const basis = read
    ? `the figures read on its page on ${day(read.asOf)}`
    : `posted ${day(posted.published)}`;
  const lines = [`USCIS's processing time for the ${page.form}, the time within which it decided 8 cases in 10, ${basis}:`];
  const asked = leadRowsWords(posted, today, page.form);
  const papers = waitPapers(posted);
  const key = keyRow(page.form, papers?.ead ?? null, papers?.ap ?? null);
  if (key) return now([`For ${key.what}, USCIS posts ${key.time.months} months at ${key.at} as of its ${day(posted.published)} posting.`, ...lines, ...rows.slice(0, CATEGORIES_SHOWN - 1), ...more(rows.length - (CATEGORIES_SHOWN - 1))]);
  if (asked) return now([`USCIS posts ${asked.words}, as of its ${day(asked.published)} posting.`, "Each is the time within which it decided 8 cases in 10."]);
  return now([...lines, ...rows.slice(0, CATEGORIES_SHOWN), ...more(rows.length - CATEGORIES_SHOWN)]);
}

const more = (n: number) => (n > 0 ? [`${formatInt(n)} more ${n === 1 ? "category is" : "categories are"} on the page.`] : []);

// ---------------------------------------------------------------------------------------------------------------------
// A form's filing month
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Where one filing month's online cases stand for a form, from the row its page prints and in the words its share text
 * uses (src/lib/uscisMonthShare.ts), with the way to hear when USCIS reaches it. A month still filling, or one the
 * sample doesn't hold, says so and never reads as zero.
 */
export function filingMonthAnswer(form: string, month: string, sample: SampleMonthsDoc, odds: OpenOddsDoc | null = null): LookupFound {
  const page = formAsked(form);
  if (!page) throw new Error(`no page for ${form}`);
  const label = monthYear(month) ?? month;
  const link = { label: `${form}s filed in ${label}`, path: formMonthPage(form, month) };
  const row = formMonthRow(sample, form, month);
  if (!row) {
    const day = formatAsOf(sample.as_of) ?? sample.as_of;
    const why = month >= sample.as_of.slice(0, 7) ? `${label} hadn't ended on ${day}, the day of our newest figures, so there's nothing to count yet.` : `We don't have figures for ${form}s filed in ${label}.`;
    return { found: true, title: `${form}s filed in ${label}`, lines: [why], link: { label: `Every month's figures for the ${form}`, path: `/uscis-processing-times/${page.slug}` } };
  }
  const share = buildFormMonthShare({ form, slug: page.slug, row, asOf: sample.as_of });
  const reached = formReached(sample, form)?.reached.month ?? null;
  const note = mixNote(page);
  const outlooks = outlookSet(odds, sample, form);
  const ahead = outlooks.all && outlookView(outlooks.all, month);
  // A message can't offer a choice, so an I-485's answer says each petition's own, once they're told apart.
  const byKind = FILED_WITH.flatMap((k) => {
    const own = outlooks.byKind?.[k];
    return (own && outlookView(own, month)?.headline) || [];
  });
  return {
    found: true,
    title: share.title,
    lines: [
      ...share.parts.map((p) => monthPartLine(p, share.range)),
      share.basis,
      ...(ahead ? [`${byKind.length ? "Every I-485, whatever it was filed with: " : ""}${ahead.headline} ${ahead.bars.filter((b) => !b.now).map((b) => `${b.when}: ${b.text}`).join(". ")}.`, ahead.basis] : []),
      ...byKind,
      ...(note ? [note] : []),
      ...(isReached(month, reached) ? [] : [`Send /month ${form} ${month} to hear when at least half are decided.`]),
    ],
    link,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The National Visa Center
// ---------------------------------------------------------------------------------------------------------------------

/** One weekly reading of State's NVC Timeframes page (scripts/ingest_nvc_timeframes.py). */
export interface NvcReadingLike {
  asOf: string;
  createdThrough: string;
  reviewedThrough: string;
  creationLagDays: number;
  reviewLagDays: number;
  inquiriesThrough?: string;
  inquiryLagDays?: number;
}

const behind = (days: number) => (Number.isFinite(days) ? `, ${formatInt(days)} ${days === 1 ? "day" : "days"} behind` : "");

/** Where NVC is this week, as /nvc-processing-times says it (src/components/consular/NvcNow.tsx). */
export function nvcAnswer(r: NvcReadingLike | null): LookupFound {
  const link = { label: "NVC processing times", path: "/nvc-processing-times" };
  const title = "Where the National Visa Center is this week";
  if (!r) return { found: true, title, lines: ["No reading of State's NVC Timeframes page is held yet."], link };
  return {
    found: true,
    title,
    lines: [
      `Creating cases received on ${longDate(r.createdThrough) ?? r.createdThrough}${behind(r.creationLagDays)}.`,
      `Reviewing documents sent on ${longDate(r.reviewedThrough) ?? r.reviewedThrough}${behind(r.reviewLagDays)}.`,
      ...(r.inquiriesThrough && r.inquiryLagDays !== undefined
        ? [`Answering questions sent on ${longDate(r.inquiriesThrough) ?? r.inquiriesThrough}${behind(r.inquiryLagDays)}.`]
        : []),
      `From the State Department's NVC Timeframes page, as of ${longDate(r.asOf) ?? r.asOf}.`,
    ],
    link,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// A consulate
// ---------------------------------------------------------------------------------------------------------------------

export const CONSULATE_INDEX = { label: "Consulates", path: "/consular-posts" } as const;

/** What a consulate's answer adds beside its scheduling: each left out when it couldn't be read. */
export interface ConsulateExtras {
  niv?: Parameters<typeof k1Months>[0];
  /** How long a 221(g) lasted here, as people report it. */
  hold?: string | null;
  /** The next work, student and visitor visa interviews, from State's wait table. */
  waits?: string | null;
  /** Visas issued each month to nationals of the 75 countries refused in 2026, beside everyone else. */
  seventyFive?: readonly SeventyFiveMonth[] | null;
  refusals?: { fy: number; immigrantFindings: number; top: { code: string; found: number } | null } | null;
}

/** Whether a consulate's country is one of the 75 whose nationals State refused from January to August 2026. */
export function inSeventyFive(slug: string): boolean {
  const here = countriesOf(slug).map((c) => c.toLowerCase());
  return SEVENTY_FIVE.countries.some(([name, key]) => here.includes(name.toLowerCase()) || here.includes(key));
}

/** What the 75-country pause left behind, as /visa-issuances counts it: the newest month against a year earlier. */
function seventyFiveLine(months: readonly SeventyFiveMonth[]): string | null {
  const y = yearOnYear(months);
  if (!y) return null;
  const moved = y.all75.percent === null ? "" : `, ${changeWords(y.all75)} on ${monthYear(y.yearBefore)}`;
  return `State refused immigrant visas to nationals of 75 countries, this one among them, from ${longDate(SEVENTY_FIVE.effective)} until a court ended it on ${longDate(SEVENTY_FIVE.vacated)}. Nationals of the 75 got ${formatInt(y.all75.to)} in ${monthYear(y.newest)}${moved}.`;
}

/** "Mar-2023, 14 months back", or that State shows no month. */
function cellWords(cell: IvCell, asOf: string): string {
  if (!cell.month) return "no month shown";
  const back = behindLabel(cell, asOf);
  return `${cell.printed || cell.month}, ${lowerFirst(back)}`;
}

/** The K-1 visas a post issued in State's newest month, dated; nothing when it issued none or isn't in State's tables. */
function k1Line(niv: ConsulateExtras["niv"] | null): string | null {
  const k1 = k1Months(niv ?? null)?.at(-1);
  return k1 && k1.issued > 0 ? `K-1 fiancé(e) visas issued here in ${monthYear(k1.month)}: ${formatInt(k1.issued)}, from State's monthly table.` : null;
}

/**
 * A consulate's figures, as its page shows them: the month NVC is scheduling in each category at State's newest
 * update, employment first; the visas it issued when State's scheduling table doesn't list it; then the caution its
 * page puts beside the figures: the post's own status from State, else the worldwide interview pause.
 */
export function consulateAnswer(
  p: ConsulateRow,
  index: { asOf: string | null; issuedFrom: string | null; issuedTo: string | null },
  pause: ConsularPause = CONSULAR_PAUSE,
  extras: ConsulateExtras = {},
): LookupFound {
  const lines: string[] = [];
  const asOf = index.asOf;
  if (p.work) {
    lines.push(`The consulate in ${p.name} issues work, student and visitor visas. Green card interviews are held at another consulate.`);
    if (extras.waits) lines.push(extras.waits);
    const issued = k1Line(extras.niv ?? null);
    if (issued) lines.push(issued);
    if (extras.hold) lines.push(`${extras.hold} People's own reports.`);
    return { found: true, title: consulateChoice(p), lines, link: { label: workPostHeading(p.name), path: `${CONSULATE_INDEX.path}/${p.slug}` } };
  }
  if (p.now && asOf) {
    const when = `State's update of ${longDate(asOf) ?? asOf}`;
    const eb = p.now.employment;
    lines.push(
      eb.month
        ? `${IV_CATEGORY_LABEL.employment} cases: NVC is scheduling those documentarily complete in ${cellWords(eb, asOf)}, ${when}.`
        : `${IV_CATEGORY_LABEL.employment} cases: no month shown in ${when}.`,
    );
    lines.push(`${IV_CATEGORY_LABEL.family}: ${cellWords(p.now.family, asOf)}. ${IV_CATEGORY_LABEL.immediate}: ${cellWords(p.now.immediate, asOf)}.`);
  } else {
    lines.push(`State's scheduling table doesn't list ${p.name}, so there's no month to show for it yet.`);
    if (p.issued !== null && p.issued > 0 && p.employment !== null && index.issuedFrom && index.issuedTo) {
      lines.push(
        `The consulate in ${p.name} issued ${formatInt(p.issued)} immigrant visas from ${monthYear(index.issuedFrom)} to ${monthYear(index.issuedTo)}, ${formatInt(p.employment)} of them employment-based.`,
      );
    }
  }
  const status = postStatusOf(p.slug);
  if (status) {
    const headline =
      status.state === "limited"
        ? `The US embassy or consulate in ${status.name} has only limited visa processing now.`
        : `The US embassy or consulate in ${status.name} isn't holding immigrant visa interviews now.`;
    lines.push(status.goTo ? `${headline} State sends immigrant visa cases from there to ${status.goTo}.` : headline);
  } else if (pauseActive(pause)) {
    lines.push(`Consulate interviews are paused at most posts: State postponed immigrant visa interviews worldwide from ${pause.sinceLabel} and has named no end date.`);
  }
  const listed = travelBanCountryNamed(POST_COUNTRY[p.slug] ?? "");
  if (listed) {
    lines.push(`${TRAVEL_BAN.name} also restricts immigrant visas for ${listed.nationals}, whichever consulate they apply at, with exceptions. In effect since ${longDate(TRAVEL_BAN.effective)}.`);
  }
  const paused75 = inSeventyFive(p.slug) ? seventyFiveLine(extras.seventyFive ?? []) : null;
  if (paused75) lines.push(paused75);
  const k1 = k1Line(extras.niv ?? null);
  if (k1) lines.push(k1);
  if (extras.hold) lines.push(`${extras.hold} People's own reports.`);
  const r = extras.refusals;
  if (r) {
    const top = r.top ? `, most often under ${r.top.code} (${formatInt(r.top.found)})` : "";
    lines.push(`Worldwide, not at this consulate: in FY${r.fy} State recorded ${formatInt(r.immigrantFindings)} ineligibility findings on immigrant visa applications${top}.`);
  }
  return { found: true, title: consulateChoice(p), lines, link: { label: `${p.name}: immigrant visas`, path: `${CONSULATE_INDEX.path}/${p.slug}` } };
}

// ---------------------------------------------------------------------------------------------------------------------
// The answer
// ---------------------------------------------------------------------------------------------------------------------

/** The office the words name, read and worded, or the names it could be. `read` loads one office's figures. */
export async function lookUpOffice(asked: string, read: (o: UscisOffice) => Promise<OfficeReadings>): Promise<LookupAnswer> {
  const picked = pickPlace(asked, officePlaces());
  if (!("one" in picked)) return choicesAnswer(picked, asked, officeChoice, OFFICE_INDEX);
  return officeAnswer(picked.one, await read(picked.one));
}

/** The consulate the words name, worded from the consulates' index, or the names it could be. */
export async function lookUpConsulate(
  asked: string,
  index: { asOf: string | null; issuedFrom: string | null; issuedTo: string | null; posts: readonly ConsulateRow[] },
  read: (p: ConsulateRow) => Promise<ConsulateExtras> = async () => ({}),
): Promise<LookupAnswer> {
  const picked = pickPlace(asked, consulatePlaces(index.posts));
  if (!("one" in picked)) return choicesAnswer(picked, asked, consulateChoice, CONSULATE_INDEX);
  return consulateAnswer(picked.one, index, CONSULAR_PAUSE, await read(picked.one));
}

// ---------------------------------------------------------------------------------------------------------------------
// TPS applications and visa refusals: one national answer each, no words to match
// ---------------------------------------------------------------------------------------------------------------------

/**
 * How many TPS applications were waiting at the end of USCIS's newest quarter (the reading /v1/uscis/figures?family=tps
 * gives), then the median for the I-821s it decided, from its all-forms quarterly file when that could be read. Each
 * figure names its own quarter. Null when no counted number is held.
 */
export function tpsAnswer(
  tps: { history: readonly UscisFigure[] } | null,
  median: { quarterEnd: string; medianMonths: number } | null,
): LookupFound | null {
  const waiting = [...(tps?.history ?? [])].filter((f) => f.measure === "pending" && f.span === "quarter").sort((a, b) => (a.period < b.period ? -1 : 1)).at(-1);
  if (!waiting || waiting.kind !== "counted" || waiting.value === null) return null;
  const end = longDate(waiting.report.quarterEnd) ?? waiting.report.quarterEnd;
  const lines = [`${formatInt(waiting.value)} TPS applications (Form I-821) were waiting at the end of the quarter to ${end}, in USCIS's quarterly report.`];
  if (median) {
    lines.push(`USCIS's median for the I-821s it decided in the quarter to ${longDate(median.quarterEnd) ?? median.quarterEnd}: ${monthsPhrase(median.medianMonths)}.`);
  }
  return { found: true, title: "TPS applications", lines, link: { label: "TPS countries and dates", path: "/tps" } };
}

/** The three grounds with the most findings in State's newest year, for immigrant and for nonimmigrant visas. */
export function refusalsAnswer(fy: number, rows: readonly RefusalRow[]): LookupFound | null {
  const listed = (field: "ivFound" | "nivFound") =>
    topGrounds(rows, field, 3)
      .map((r) => `${r.code} ${lowerFirst(r.ground)} (${formatInt(r[field]!)})`)
      .join("; ");
  const immigrant = listed("ivFound");
  const nonimmigrant = listed("nivFound");
  if (!immigrant || !nonimmigrant) return null;
  return {
    found: true,
    title: `Why visas were refused, ${fyLabel(fy)}`,
    lines: [
      `Immigrant visas, ${fyLabel(fy)}: ${immigrant}.`,
      `Nonimmigrant visas, ${fyLabel(fy)}: ${nonimmigrant}.`,
      "Worldwide findings from State's yearly report. One application can be refused on more than one ground, and some findings are overcome later.",
    ],
    link: { label: "Why visas are refused", path: "/visa-refusals" },
  };
}
