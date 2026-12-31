/**
 * Public records as the assistant is handed them. The figures are the API's own reads; what's added is what one reply
 * needs from more than one of them: ours beside USCIS's posted time, the people ahead beside a bulletin, a court found by
 * its city. A list is written as rows under one header, so a long answer takes a fraction of a model's allowance.
 */
import "server-only";

import { formatInt, formatShareOf } from "@convex/lib/format";
import { longDate, monthLabel } from "@convex/lib/months";
import { SITE_URL } from "@/lib/constants/site";
import { ANSWER_LIMIT, compact } from "@/lib/api/compact";
import {
  readAccountUpdates,
  readCourt,
  readCourts,
  readJudge,
  readJudges,
  readStepTimes,
  readTimelines,
  readUscisProcessingTimes,
  type AccountUpdatesAsk,
  formName,
} from "@/lib/api/figureReads";
import { readTimesAtPlace, type PlaceAsk } from "@/lib/api/placeAnswer";
import { readBulletin, type ReadResult } from "@/lib/api/reads";
import { formatDollars } from "@/lib/format";
import { FAMILY_FORMS, FORM_STEPS } from "@/lib/formSteps";
import { peopleAheadOf, readLine } from "@/lib/greenCard/lineAhead";
import { LINE_CATEGORY_LABEL, LINE_COUNTRY_LABEL, rangeText, type LineCategory } from "@/lib/greenCardLine";
import { PREMIUM_ROWS } from "@/lib/premiumPage";
import { captureError } from "@/lib/sentry";
import { isCenter, officeByCode, officeKey } from "@/lib/uscisOffices";

type Data = Record<string, unknown>;
type Read = ReadResult<Data>;

// ── A long list as rows under one header ─────────────────────────────────────

/** Fewer rows than this read as well with their names on. */
const ROWS_AS_A_TABLE = 6;

const isPlain = (v: unknown) => v === null || v === undefined || typeof v !== "object";
/** A share is kept from 0 to 1, and is read as a percent that's never a clean 0% or 100% it isn't: 2,455 of 2,463 is "over 99%". */
const said = (key: string, v: unknown): unknown => (/Share$/.test(key) && typeof v === "number" && v >= 0 && v <= 1 ? formatShareOf(v, 1) : v);
const cell = (key: string, v: unknown): string => String(said(key, typeof v === "number" ? rounded(v) : v) ?? "").replaceAll("|", "/");

function tableOf(rows: readonly unknown[]): Data | null {
  if (rows.length < ROWS_AS_A_TABLE || !rows.every((r) => r && typeof r === "object" && !Array.isArray(r) && Object.values(r).every(isPlain))) return null;
  const list = rows as Data[];
  const keys = [...new Set(list.flatMap(Object.keys))].filter((k) => list.some((r) => r[k] !== null && r[k] !== undefined));
  // A value every row repeats is said once.
  const same = keys.filter((k) => list.every((r) => r[k] === list[0]![k]));
  const each = keys.filter((k) => !same.includes(k));
  return {
    ...(same.length ? { everyRow: Object.fromEntries(same.map((k) => [k, said(k, list[0]![k])])) } : {}),
    columns: each.join(" | "),
    rows: list.map((r) => each.map((k) => cell(k, r[k])).join(" | ")),
  };
}

/** Sixteen decimals say nothing a reply can use, and take the model's allowance. */
const rounded = (v: number): number => Math.round(v * 10_000) / 10_000;

export function asTables(value: unknown): unknown {
  if (typeof value === "number") return rounded(value);
  if (Array.isArray(value)) return tableOf(value) ?? value.map(asTables);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, asTables(v)]));
}

/** An answer small enough for a free model's minute: its lists as tables, then, only if it's still too long, cut. */
export function forModel(data: unknown, page: string, operation = "chat"): { data: unknown; shortened?: string } {
  const whole = asTables(data);
  if (!data || typeof data !== "object" || JSON.stringify(whole).length <= ANSWER_LIMIT) return { data: whole };
  const { data: short, cuts, slimmed } = compact(operation, data as Data);
  if (cuts.length === 0 && !slimmed) return { data: whole };
  const lists = cuts.map((c) => `${c.path.replaceAll("[]", "")}: ${c.kept} of ${c.of}${c.newest ? ", the newest" : ""}`);
  const cut = lists.length ? `Some lists are cut here (${lists.join("; ")}). Say so if one is what they asked for, and link ${page}, which has them all.` : "";
  return { data: asTables(short), shortened: [slimmed, cut].filter(Boolean).join(" ") };
}

// ── How long a form takes: USCIS's time and ours ─────────────────────────────

type Step = { from: string; to: string; toLabel: string; fromLabel: string; entered: number; reached: number; p25Days: number | null; medianDays: number | null; p75Days: number | null };

/** One step of our receipt sample in words, or null with no time yet. A quarter's time was read out as the middle, so it opens by saying there isn't one. */
export function sampleStepWords(s: Step, watchedDays: number): string | null {
  const what = `${s.fromLabel} to ${s.toLabel.toLowerCase()}`;
  const of = `${formatInt(s.entered)} receipts followed, ${formatInt(s.reached)} there so far`;
  if (s.medianDays !== null) return `${what}: about half within ${formatInt(s.medianDays)} days, worked out from those still waiting too (${of}).`;
  if (s.p25Days !== null) return `${what}: no usual time yet, because fewer than half have got there in the ${watchedDays} days watched (${of}). Only the quickest quarter took ${formatInt(s.p25Days)} days or fewer.`;
  return null;
}

type Reported = { id: string; label: string; cases: number; medianDays: number | null; p25Days: number | null; p75Days: number | null; nineInTenDays: number | null; windowDays: number; allTime: boolean };

const reportedWords = (s: Reported): string =>
  `${s.label}: half within ${formatInt(s.medianDays!)} days${s.p25Days !== null && s.p75Days !== null ? `, the middle half between ${formatInt(s.p25Days)} and ${formatInt(s.p75Days)}` : ""} (${formatInt(s.cases)} people${s.allTime ? "" : `, the last ${s.windowDays} days`}).`;

/** Our own figures for a form, each named, or what couldn't be read. Null for a form we hold nothing on. */
export async function oursFor(form: string): Promise<Data | null> {
  const part = async (read: () => Promise<Read>): Promise<Extract<Read, { ok: true }> | null> => {
    try {
      const r = await read();
      if (!r.ok && r.status >= 500) throw new Error(r.message);
      return r.ok ? r : null;
    } catch (error) {
      captureError(error);
      return null;
    }
  };
  const [sample, people] = await Promise.all([
    part(() => readStepTimes({ form, office: null })),
    part(() => readTimelines({ basis: FAMILY_FORMS.has(form) ? "family" : null })),
  ]);
  const watched = (sample?.data.watchingDays as number | undefined) ?? 0;
  const decided = ((sample?.data.steps ?? []) as Step[]).filter((s) => s.to === "decided" && ["received", "evidence-answered", "interview", "biometrics"].includes(s.from));
  const timed = decided.flatMap((s) => sampleStepWords(s, watched) ?? []);
  const steps = new Set(FORM_STEPS[form] ?? []);
  const reported = ((people?.data.steps ?? []) as Reported[]).filter((s) => steps.has(s.id) && s.medianDays !== null);
  if (decided.length === 0 && reported.length === 0) return null;
  return {
    ...(decided.length ? { ourReceiptSample: { says: timed.length ? timed : [`No time to a decision yet: our sample has followed these receipts for ${watched} days, too short for this form.`], source: sample!.meta.source, asOf: sample!.meta.asOf, page: sample!.meta.url } } : {}),
    ...(reported.length ? { peoplesOwnReports: { cases: FAMILY_FORMS.has(form) ? "family-based" : "employment-based", says: reported.map(reportedWords), source: people!.meta.source, asOf: people!.meta.asOf, page: people!.meta.url } } : {}),
    howToSay: "Give USCIS's posted time and ours, each named with its day. USCIS's posted time is how long it took to decide 8 in 10; howLong gives its middle. Never average them.",
  };
}

/**
 * Two fields go by a name that can't be misread. USCIS's posted time covers 8 cases in 10, and a bare "months" was read
 * out as an average or a middle. The form's own page at USCIS was given as the link for its processing times.
 */
const POSTED_MONTHS = "monthsToDecide8In10";
const FORM_PAGE = "formAndInstructionsAtUscis";
export function postedNamed(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(postedNamed);
  if (!value || typeof value !== "object") return value;
  const posted = "months" in value && "asPrinted" in value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [posted && k === "months" ? POSTED_MONTHS : k === "uscisPage" ? FORM_PAGE : k, postedNamed(v)]));
}
const named8In10 = (r: Read): Read => (r.ok ? { ...r, data: postedNamed(r.data) as Data } : r);

/** How long at one office, center or consulate, every source apart. */
export const timesAtPlace = async (ask: PlaceAsk): Promise<Read> => named8In10(await readTimesAtPlace(ask));

/** The premium clock and fee of a form that can have it, with their unit: left to memory, business days were called calendar days. */
const premiumWords = (form?: string): string[] => {
  const name = formName(form ?? "");
  return PREMIUM_ROWS.filter((r) => r.form === name).map((r) => `${r.who} USCIS acts within ${r.days} business days for ${formatDollars(r.fee)}.`);
};

export interface PostedAsk {
  form?: string;
  office?: string;
  visa?: string;
  zip?: string;
  state?: string;
}

/**
 * USCIS's posted times for a form, with ours beside them when the question is about the form as a whole. One service
 * center has no posted time of its own, so it's answered as a place: the centers' time together, and what people there saw.
 */
export async function processingTimes(ask: PostedAsk): Promise<Read> {
  const read = await postedAndOurs(ask);
  const premium = read.ok ? premiumWords(ask.form) : [];
  return read.ok && premium.length ? { ...read, data: { ...read.data, premiumProcessing: premium } } : read;
}

async function postedAndOurs(ask: PostedAsk): Promise<Read> {
  const posted = named8In10(await readUscisProcessingTimes({ form: ask.form ?? null, office: ask.office ?? null, visa: ask.visa ?? null, zip: ask.zip ?? null, state: ask.state ?? null }));
  const center = !posted.ok && posted.status === 404 && ask.form ? officeByCode(officeKey(ask.office?.trim().toUpperCase() ?? "")) : null;
  if (center && isCenter(center)) return timesAtPlace({ place: center.code, form: ask.form });
  const form = posted.ok ? (posted.data.form as string | null) : null;
  if (!posted.ok || !form || ask.office || ask.visa) return posted;
  const ours = await oursFor(form);
  return ours ? { ...posted, data: { ...posted.data, ours } } : posted;
}

// ── A visa bulletin, and one person's place in its line ──────────────────────

export interface BulletinAsk {
  month?: string;
  category?: string;
  country?: string;
  priorityDate?: string;
}

const lineCategory = (raw: string): LineCategory | null => {
  const said = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return said === "EB2" || said === "EB3" || said === "EW3" ? said : said === "NIW" || said === "EB2NIW" ? "EB2" : null;
};
/** The four countries with lines of their own; every other is in the rest-of-world line. */
const lineCountry = (raw: string) => {
  const said = raw.toLowerCase();
  return (["india", "china", "philippines", "mexico"] as const).find((c) => said.includes(c)) ?? "worldwide";
};

async function placeInLine({ category, country, priorityDate }: { category: string; country: string; priorityDate: string }): Promise<Data> {
  const cat = lineCategory(category);
  if (!cat) return { note: "People ahead are counted for EB-2, EB-3 and other workers alone. For another category, read its cutoff above against their priority date." };
  const line = lineCountry(country);
  const page = `${SITE_URL}/tools/i485-queue-position`;
  const named = `${LINE_CATEGORY_LABEL[cat]}, ${LINE_COUNTRY_LABEL[line]}`;
  const r = await readLine({ category: cat, country: line, priorityDate });
  const day = longDate(priorityDate) ?? priorityDate;
  if (r.kind === "no-data") return { line: named, note: r.reason, page };
  if (r.kind === "current") return { line: named, says: `Nobody is ahead: ${day} is current in the ${monthLabel(r.bulletinMonth)} bulletin, so a green card can be given now.`, page };
  const people = peopleAheadOf(r);
  return {
    line: named,
    says: `${rangeText(r.peopleAhead.low, r.peopleAhead.high)} people, families counted, are ahead of ${day}.${people ? ` The line got ${formatInt(people.perYear)} green cards in FY${people.fy}.` : ""}`,
    basis: `An estimate from USCIS's counts as of ${longDate(r.awaitingAsOf) ?? r.awaitingAsOf} and the State Department's visas.`,
    page,
  };
}

export async function bulletin(ask: BulletinAsk): Promise<Read> {
  const read = (await readBulletin(ask.month ?? null)) as Read;
  if (!read.ok || !ask.category || !ask.country || !ask.priorityDate) return read;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ask.priorityDate)) return { ...read, data: { ...read.data, placeInLine: { note: "priorityDate must be YYYY-MM-DD." } } };
  return { ...read, data: { ...read.data, placeInLine: await placeInLine({ category: ask.category, country: ask.country, priorityDate: ask.priorityDate }) } };
}

// ── Account updates, by the narrowest group that has figures ─────────────────

/** The figures are kept one way at a time (an office may carry a category): the narrowest first. */
const UPDATE_GROUPS: readonly (readonly (keyof AccountUpdatesAsk)[])[] = [["office", "category"], ["office"], ["center"], ["category"], ["country"], ["code"], ["form"]];

export async function accountUpdates(ask: AccountUpdatesAsk): Promise<Read> {
  return withoutEmptyDays(await narrowestUpdates(ask));
}

/** A small group's days with nobody in them are sixty rows of zeros the model reads for nothing. */
function withoutEmptyDays(r: Read): Read {
  const figures = r.ok ? (r.data.figures as { days?: unknown } | null | undefined) : null;
  if (!r.ok || !figures || !Array.isArray(figures.days)) return r;
  return { ...r, data: { ...r.data, figures: { ...figures, days: (figures.days as { people?: number }[]).filter((d) => d.people !== 0) } } };
}

async function narrowestUpdates(ask: AccountUpdatesAsk): Promise<Read> {
  const said = (Object.keys(ask) as (keyof AccountUpdatesAsk)[]).filter((k) => ask[k]?.trim());
  if (said.length <= 1) return readAccountUpdates(ask);
  let first: Read | null = null;
  for (const group of UPDATE_GROUPS.filter((g) => g.every((k) => said.includes(k)))) {
    const r = await readAccountUpdates(Object.fromEntries(group.map((k) => [k, ask[k]])));
    first ??= r;
    if (!r.ok || !r.data.figures) continue;
    const without = said.filter((k) => !group.includes(k));
    return without.length ? { ...r, data: { ...r.data, countedBy: `${group.join(" and ")} alone. Not narrowed by ${without.join(" or ")}: say so.` } } : r;
  }
  return first ?? readAccountUpdates(ask);
}

// ── A court or a judge by name ───────────────────────────────────────────────

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * The one row a name or a slug means, the several it could, or none. A row whose own name opens with the words said wins
 * over one that only holds them: "Miami" is the Miami court, not the detention court in Miami.
 */
function named<T extends { slug: string }>(list: readonly T[], raw: string, [ownName, alsoSaid]: [(row: T) => string, (row: T) => string]): T | T[] | null {
  const said = plain(raw.replace(/\b(the|immigration|court|judge)\b/gi, " ")) || plain(raw);
  const exact = list.find((r) => r.slug === raw.trim().toLowerCase() || plain(ownName(r)) === said);
  if (exact) return exact;
  const opens = list.filter((r) => `${plain(ownName(r))} `.startsWith(`${said} `));
  if (opens.length === 1) return opens[0]!;
  const some = list.filter((r) => said.split(" ").every((w) => ` ${plain(`${ownName(r)} ${alsoSaid(r)}`)} `.includes(` ${w} `)));
  return some.length === 1 ? some[0]! : some.length > 1 ? some : null;
}

type CourtRow = { slug: string; name: string; city: string | null; state: string | null };
type JudgeRow = { slug: string; name: string; court: string | null; decisions: number; removedShare: number | null; reliefOrProtectionShare: number | null; url: string };

const notFound = (what: string, url: string): Read => ({ ok: false, status: 404, code: "not_found", message: `No ${what} by that name.`, url: `${SITE_URL}${url}` });
const several = (what: string, names: string[], url: string): Read => ({ ok: false, status: 404, code: "not_found", message: `More than one ${what} has that name.`, choices: names, url: `${SITE_URL}${url}` });

/** A name a few courts share ("New York") is answered with each one's figures, in place of a question back. */
const COURTS_AT_ONCE = 5;

async function courtsTogether(rows: readonly CourtRow[]): Promise<Read> {
  const reads = await Promise.all(rows.map((c) => readCourt(c.slug)));
  const failed = reads.find((r) => !r.ok);
  if (failed) return failed;
  const got = reads.flatMap((r) => (r.ok ? [r] : []));
  const { asOf, fiscalYear, everyCourt } = got[0]!.data;
  return {
    ...got[0]!,
    data: {
      asOf,
      fiscalYear,
      note: `${got.length} courts go by those words: give each one's figure by its name, and don't ask which.`,
      courts: got.map(({ data: { asOf: _asOf, fiscalYear: _fy, everyCourt: _every, ...own } }) => own),
      everyCourt,
    },
    meta: { ...got[0]!.meta, url: `${SITE_URL}/immigration-courts` },
  };
}

export async function courts({ court, judge, judgesAt }: { court?: string; judge?: string; judgesAt?: string }): Promise<Read> {
  if (judge) {
    const all = await readJudges(null);
    if (!all.ok) return all;
    const found = named(all.data.judges as JudgeRow[], judge, [(j) => j.name, () => ""]);
    if (Array.isArray(found)) return several("judge", found.slice(0, 8).map((j) => `${j.name} (${j.court})`), "/immigration-judges");
    return found ? readJudge(found.slug) : notFound("immigration judge", "/immigration-judges");
  }
  const asked = court ?? judgesAt;
  if (!asked) return readCourts();
  const all = await readCourts();
  if (!all.ok) return all;
  const found = named(all.data.courts as CourtRow[], asked, [(c) => c.name, (c) => `${c.city ?? ""} ${c.state ?? ""}`]);
  if (Array.isArray(found)) return found.length > COURTS_AT_ONCE || judgesAt ? several("court", found.slice(0, 8).map((c) => c.name), "/immigration-courts") : courtsTogether(found);
  if (!found) return notFound("immigration court", "/immigration-courts");
  if (!judgesAt) return readCourt(found.slug);
  const at = await readJudges(found.slug);
  if (!at.ok) return at;
  const judges = [...(at.data.judges as JudgeRow[])].sort((a, b) => (b.reliefOrProtectionShare ?? -1) - (a.reliefOrProtectionShare ?? -1));
  return {
    ...at,
    data: {
      court: found.name,
      asOf: at.data.asOf,
      order: "Highest share of relief or protection first; a judge with too few decisions for a share is last, with none. Relief or protection covers asylum and every other kind, so it isn't an asylum grant rate.",
      judges: judges.map(({ name, decisions, reliefOrProtectionShare, removedShare }) => ({ name, decisions, reliefOrProtectionShare, orderedRemovedShare: removedShare })),
      judgePages: `${SITE_URL}/immigration-judges`,
    },
  };
}
