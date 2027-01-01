/**
 * Public records as the assistant is handed them. The figures are the API's own reads; what's added is what one reply
 * needs from more than one of them: ours beside USCIS's posted time, the people ahead beside a bulletin, a court found by
 * its city. A list is written as rows under one header, so a long answer takes a fraction of a model's allowance.
 */
import { waitSentences } from "@/lib/stepTimes";
import "server-only";

import { deniedShareOfDecisions } from "@convex/lib/approval";
import { isAlertCategory, isFamilyLine, linePath } from "@convex/lib/bulletinLineNames";
import { countWords, formatInt, formatShareOf } from "@convex/lib/format";
import { longDate, monthYear } from "@convex/lib/months";
import { SITE_URL } from "@/lib/constants/site";
import { ANSWER_LIMIT, compact } from "@/lib/api/compact";
import {
  readAccountUpdates,
  readConsulate,
  readConsulates,
  readCourt,
  readCourts,
  readJudge,
  readJudges,
  readN400Offices,
  readNextCodes,
  readStepTimes,
  readTimelines,
  readUscisAsylum,
  readUscisDecisions,
  readUscisI130,
  readUscisI140,
  readUscisI485,
  readUscisMonthSoFar,
  readUscisPremium,
  readUscisProcessingTimes,
  readUscisQuarterlyFigures,
  readUscisRfeRates,
  type AccountUpdatesAsk,
  formName,
} from "@/lib/api/figureReads";
import { readTimesAtPlace, type PlaceAsk } from "@/lib/api/placeAnswer";
import { readBulletin, readEntity, readEstimate, readGroup, readQueue, searchEntities, type ReadResult } from "@/lib/api/reads";
import { withDaysSaid } from "@/lib/ai/namedDays";
import { asylumDecidedLine } from "@/lib/asylumDecided";
import { IV_CATEGORIES, IV_CATEGORY_LABEL, type IvCategory } from "@/lib/consular/scheduling";
import { getEntityTimes } from "@/lib/db/entityTimes";
import { getLiveBacklog } from "@/lib/db/publicData";
import { getPwdSummary, permScope } from "@/lib/db/pwdCases";
import { getPwdLine } from "@/lib/db/pwdDayQueue";
import { occupationSlugs } from "@/lib/db/reference";
import { getI130Offices, getUscisFormRows } from "@/lib/db/uscisQuarterly";
import { getVisaWaits } from "@/lib/db/visaWaits";
import { formatDollars } from "@/lib/format";
import { FAMILY_FORMS, FORM_STEPS } from "@/lib/formSteps";
import { peopleAheadOf, readLine } from "@/lib/greenCard/lineAhead";
import { lineStanding, readBulletinLine } from "@/lib/greenCard/lineStanding";
import { yearsText, type LineCategory } from "@/lib/greenCardLine";
import type { CaseBulletinLine } from "@/lib/perm";
import { PREMIUM_ROWS } from "@/lib/premiumPage";
import { CURRENT_PERIOD } from "@/lib/permEras";
import { PREMIUM_LABELS } from "@/lib/reportedI140";
import type { I140Summary } from "@/lib/reportedSummary";
import { captureError } from "@/lib/sentry";
import { softFail } from "@/lib/softRead";
import { easternDay } from "@/lib/time";
import { nextCode } from "@/lib/uscis/nextCodes";
import { isCenter, officeByCode, officeKey } from "@/lib/uscisOffices";
import { quarterLabel } from "@/lib/uscisQuarterlyShape";
import { FEATURED, NEXT_INTERVIEWS, waitWords } from "@/lib/visaWaits";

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

// ── DOL's two lines ──────────────────────────────────────────────────────────

/** The newest filing months, each in a sentence of its own: as rows of a table, the month a person named was passed over. */
const PWD_MONTHS_SENT = 9;
const PERM_MONTHS_SENT = 12;
const byFilingMonth = (what: string, months: readonly { month: string; total: number; decided: number; pending: number }[] | null | undefined, sent: number) =>
  months?.length
    ? months
        .slice()
        .sort((a, b) => (a.month < b.month ? 1 : -1))
        .slice(0, sent)
        .map((m) => `${monthYear(m.month)}: ${formatInt(m.decided)} of the ${formatInt(m.total)} ${what} filed that month are decided, ${formatInt(m.pending)} are still waiting.`)
    : null;

/** DOL's averages over past decisions, in one sentence: as bare numbers they became the wait of a case filed today. */
function withPastAverages({ averageDays, ...perm }: Data): Data {
  const rows = ((averageDays ?? []) as { period: string | null; calendarDays: number | null }[]).filter((a) => a.period && a.calendarDays !== null);
  return rows.length
    ? { ...perm, pastDecisionsOnly: `What cases DOL already decided had waited, on average: ${rows.map((a) => `${formatInt(a.calendarDays!)} days over its ${a.period!.toLowerCase()}`).join(", ")}. Never the wait of a case filed now.` }
    : perm;
}

/**
 * DOL's queue with the two questions it's asked most worked out. "How long for one filed today" was answered with what
 * DOL's past decisions had waited, and a wage request filed in October with the month DOL's own page last printed.
 */
export async function dolQueue(now: number = Date.now()): Promise<Read> {
  const [queue, estimate, line, requests, filed] = await Promise.all([
    readQueue(),
    part(() => readEstimate({ filed: easternDay(now) })),
    getPwdLine().catch(softFail("chat/dolQueue.getPwdLine", null)),
    getPwdSummary().then(permScope).catch(softFail("chat/dolQueue.getPwdSummary", null)),
    getLiveBacklog().catch(softFail("chat/dolQueue.getLiveBacklog", null)),
  ]);
  if (!queue.ok) return queue;
  const data = withDaysSaid(queue.data, now);
  const today = estimate?.data;
  // Both lists of months are said below: the API's rows would be a second copy, and only the older months add to it.
  const { pendingPermByFilingMonth, ...rest } = data;
  const { permRequestsPending: _, ...wageRequests } = data.prevailingWage as Data;
  const newest = new Set((filed ?? []).map((m) => m.month).sort().slice(-PERM_MONTHS_SENT));
  const older = ((pendingPermByFilingMonth ?? []) as { month: string; pending: number }[]).filter((m) => m.pending > 0 && !newest.has(m.month));
  return {
    ...queue,
    data: {
      ...rest,
      perm: {
        ...withPastAverages(data.perm as Data),
        oneFiledToday:
          today?.kind === "date"
            ? {
                likely: longDate(today.estimatedDate as string),
                between: `${longDate(today.earliest as string)} and ${longDate(today.latest as string)}`,
                casesAhead: today.pendingCasesAhead,
                says: "PERM Tracker's estimate for a case filed today, the same for every employer. What past cases waited isn't the answer to that.",
              }
            : null,
        byFilingMonth: byFilingMonth("PERM cases", filed, PERM_MONTHS_SENT),
        olderMonthsStillWaiting: older.length ? older.map((m) => `${monthYear(m.month)}: ${formatInt(m.pending)}`).join("; ") : null,
      },
      prevailingWage: {
        ...wageRequests,
        decidingNow: line ? { filedOn: longDate(line.day), asOf: line.asOf, source: "PERM Tracker's check of DOL's case status, newer than the months DOL prints" } : null,
        byFilingMonth: byFilingMonth("PERM wage requests", requests?.byMonth, PWD_MONTHS_SENT),
      },
    },
  };
}

// ── An employer's, a law firm's or an occupation's PERM record ───────────────

const SOC = /^(\d{2}-\d{4})/;

/**
 * The record with what its two headline figures count said beside them: a share read out as "of 55,720 published" was of
 * the certified and denied alone. An occupation is found by its SOC code too, which is the name the other tools give it.
 */
export async function sponsorRecord(kind: Parameters<typeof readEntity>[0], slug: string, time?: string): Promise<Read> {
  const soc = kind === "occupation" ? SOC.exec(slug)?.[1] : undefined;
  const own = soc ? ((await occupationSlugs([soc])).get(soc) ?? slug) : slug;
  const [r, lately] = await Promise.all([readEntity(kind, own, time), getEntityTimes(kind, own).catch(softFail("chat/sponsor.getEntityTimes", null))]);
  if (!r.ok) return r;
  const { medianDaysToDecision, ...rest } = r.data as Record<string, number | null>;
  const { publishedCases, certified, denied, certifiedShare } = rest;
  if (publishedCases == null || certified == null || denied == null) return r;
  const withdrawn = publishedCases - certified - denied;
  const year = lately?.perm;
  return {
    ...r,
    data: {
      // A bare median was given with no years on it, so each one goes only in a sentence that holds its own.
      ...rest,
      ...(kind === "employer" ? { besideItsH1bWages: "Different forms, years and jobs. No record says why the two differ: give both figures and no reason." } : {}),
      says: [
        certifiedShare === null || certifiedShare === undefined
          ? null
          : `${formatShareOf(certifiedShare, 1)} of the ${formatInt(certified + denied)} cases certified or denied ${CURRENT_PERIOD} were certified${withdrawn > 0 ? `; ${formatInt(withdrawn)} more were withdrawn and aren't in that share` : ""}.`,
        year?.p50 == null ? null : `Half of the ${formatInt(year.n)} cases decided in the newest 12 months took ${formatInt(year.p50)} days or less from filing to decision.`,
        medianDaysToDecision == null ? null : `Half of the cases decided ${CURRENT_PERIOD} took ${formatInt(medianDaysToDecision)} days or less from filing to decision.`,
      ].filter(Boolean),
    },
  };
}

/**
 * Sponsors found by name, with the first one's record. The rows keep only what ranks them: their bare medians and shares
 * were answered from, with no years on them, and the record that holds both windows was never opened.
 */
export async function findSponsors(kind: Parameters<typeof readEntity>[0], name: string): Promise<Read> {
  // An occupation asked for by its code: the search reads names, and found nothing.
  if (kind === "occupation" && SOC.test(name)) return sponsorRecord(kind, name);
  const found = await searchEntities(kind, name, 10);
  if (!found.ok) return found;
  const rows = found.data.results as { slug: string; name: string; rankByVolume: number | null; publishedCases: number; url: string }[];
  const first = rows[0] ? await part(() => sponsorRecord(kind, rows[0]!.slug)) : null;
  return {
    ...found,
    data: {
      results: rows.map(({ slug, name: named, rankByVolume, publishedCases, url }) => ({ slug, name: named, rankByVolume, publishedCases, url })),
      more: found.data.more,
      ...(first
        ? {
            recordOfTheFirst: Object.fromEntries(
              ["name", "slug", "says", "certified", "denied", "pendingNow", "filingsLast12Months", "decidedInNewest12Months", "besideItsH1bWages", first.data.medianOfferedWage ? "medianOfferedWage" : "medianAnnualWage"].flatMap((k) =>
                first.data[k] == null ? [] : [[k, first.data[k]]],
              ),
            ),
          }
        : {}),
    },
  };
}

/** A state's, industry's, city's or country's record: a share of denials was read out as one of every decision, withdrawals too. */
export async function groupRecord(kind: Parameters<typeof readGroup>[0], slug: string): Promise<Read> {
  const r = await readGroup(kind, slug);
  if (!r.ok) return r;
  const { denialRate, ...rest } = r.data as Record<string, unknown>;
  const { certified, denied, withdrawn } = rest as Record<string, number | null | undefined>;
  const share = certified == null || denied == null ? null : deniedShareOfDecisions(certified, denied);
  return denialRate === undefined && share === null
    ? r
    : {
        ...r,
        data: {
          ...rest,
          says:
            share === null
              ? null
              : `${formatShareOf(share, 1)} of the ${formatInt(certified! + denied!)} cases certified or denied were denied (${formatInt(denied!)})${withdrawn ? `; ${formatInt(withdrawn)} more were withdrawn and count as neither` : ""}.`,
        },
      };
}

/**
 * What came next after an account code, in words. The code that comes with an approval is our own reading of it: handed
 * over as a meaning, it was told to people as an approval two days away.
 */
export async function nextCodes(form?: string, code?: string): Promise<Read> {
  const r = await readNextCodes(form, code);
  if (!r.ok) return r;
  const codes = r.data.codes as { form: string; code: string; meaning: string | null }[];
  return {
    ...r,
    data: {
      ...r.data,
      codes: codes.map(({ form: on, code: c, meaning }) => {
        const next = nextCode(on, c)!;
        return {
          form: on,
          code: c,
          meaning,
          cameNext: `Of ${formatInt(next.people)} people who shared ${c} on an ${on}: ${next.rows.map((row) => `${row.label} for ${formatInt(row.people)}${row.when ? ` (${row.when})` : ""}`).join("; ")}.${next.rows.length > 1 ? " One person can be in two of these." : ""}`,
          ...(next.overcounted
            ? { aboutH008: "USCIS explains H008 nowhere. Our reading is that it comes with approvals, so name the code and never call it an approval. People share most when they're approved, so it shows here more often than it really comes." }
            : {}),
        };
      }),
    },
  };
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

type Reported = { id: string; label: string; cases: number; medianDays: number | null; p25Days: number | null; p75Days: number | null; nineInTenDays: number | null; windowDays: number; allTime: boolean; stillWaiting?: number | null; stillWaitingLonger?: number | null };

const reportedWords = (s: Reported): string => {
  const said = waitSentences({ n: s.cases, median: s.medianDays, p25: s.p25Days, p75: s.p75Days, open: s.stillWaiting, openLonger: s.stillWaitingLonger });
  const window = s.allTime ? "" : ` over the last ${s.windowDays} days`;
  return [`${s.label}${window}: ${said.done ?? `half within ${formatInt(s.medianDays!)} days (${formatInt(s.cases)} people).`}`, said.waiting].filter(Boolean).join(" ");
};

/** A read the answer can go without: null when it couldn't be made, told to us and never to the person as "none". */
async function part(read: () => Promise<Read>): Promise<Extract<Read, { ok: true }> | null> {
  try {
    const r = await read();
    if (!r.ok && r.status >= 500) throw new Error(r.message);
    return r.ok ? r : null;
  } catch (error) {
    captureError(error);
    return null;
  }
}

/** Our own figures for a form, each named, or what couldn't be read. Null for a form we hold nothing on. */
export async function oursFor(form: string): Promise<Data | null> {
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
    ...(decided.length ? { ourReceiptSample: { says: timed.length ? timed : [`No time to a decision yet: we have followed these receipts for ${watched} days, too short for this form.`], source: sample!.meta.source, asOf: sample!.meta.asOf, page: sample!.meta.url } } : {}),
    ...(reported.length ? { peoplesOwnReports: { cases: FAMILY_FORMS.has(form) ? "family-based" : "employment-based", says: reported.map(reportedWords), source: people!.meta.source, asOf: people!.meta.asOf, page: people!.meta.url } } : {}),
    howToSay: "Give USCIS's posted time and ours, each named with its day. USCIS's posted time is how long it took to decide 8 in 10; uscisOwnQuarterlyMedian gives its middle. Never average them.",
  };
}

const FAMILY_WORDS = /\b(family|marriage|married|spouse|husband|wife|parents?|relatives?)\b/i;

/** A question about a step that names no form: "when does my card come after approval" was answered "1 to 3 weeks", from memory. */
const SAID_WITHOUT_ITS_NUMBER: readonly (readonly [RegExp, string])[] = [
  [/\b(green card|physical card|card (delivery|production|mailed|in the mail)|adjustment of status)\b/i, "I-485"],
  [/\b(work permit|ead|employment authorization)\b/i, "I-765"],
  [/\b(naturalization|citizenship|oath)\b/i, "N-400"],
];

/**
 * How long each step took, for the forms a question about how things work names. The guides hold no times, and a model
 * asked for them filled the gap from memory ("biometrics typically 3 to 6 weeks"), so the figures come with the guides.
 */
export async function stepTimesNamed(question: string): Promise<Data[] | null> {
  const numbered = [...question.matchAll(/\b([ING])-?(\d{3,4}[A-Z]?)\b/gi)].map((m) => `${m[1]}-${m[2]}`.toUpperCase());
  const worded = numbered.length ? [] : SAID_WITHOUT_ITS_NUMBER.filter(([said]) => said.test(question)).map(([, form]) => form);
  const forms = [...new Set([...numbered, ...worded])].slice(0, 2);
  const read = await Promise.all(forms.map((form) => stepTimesOf(form, FAMILY_FORMS.has(form) || FAMILY_WORDS.test(question))));
  const held = read.filter((r) => r !== null);
  return held.length ? held : null;
}

/** An office's N-400 line, with how long each step took across the country: the office's figure is for the decision alone. */
export async function citizenshipWaits(ask: { office?: string; filed?: string }): Promise<Read> {
  const [office, howLongEachStepTook] = await Promise.all([readN400Offices(ask), stepTimesOf("N-400", false)]);
  return named8In10(
    office.ok && howLongEachStepTook ? { ...office, data: { ...office.data, howLongEachStepTook: { covers: "The whole country, no one office.", ...howLongEachStepTook } } } : office,
  );
}

async function stepTimesOf(form: string, family: boolean): Promise<Data | null> {
  const [sample, people] = await Promise.all([
    part(() => readStepTimes({ form, office: null })),
    FORM_STEPS[form] ? part(() => readTimelines({ basis: family ? "family" : null })) : null,
  ]);
  const watched = (sample?.data.watchingDays as number | undefined) ?? 0;
  const steps = new Set(FORM_STEPS[form] ?? []);
  const reported = ((people?.data.steps ?? []) as Reported[]).filter((s) => steps.has(s.id) && s.medianDays !== null).map(reportedWords);
  const sampled = ((sample?.data.steps ?? []) as Step[]).filter((s) => s.medianDays !== null).flatMap((s) => sampleStepWords(s, watched) ?? []);
  if (reported.length + sampled.length === 0) return null;
  return {
    form,
    ...(reported.length ? { peoplesOwnReports: { cases: family ? "family-based" : "employment-based", says: reported, asOf: people!.meta.asOf, page: people!.meta.url } } : {}),
    ...(sampled.length ? { ourReceiptSample: { says: sampled, asOf: sample!.meta.asOf, page: sample!.meta.url } } : {}),
    howToSay: "These are the only times to give for this form's steps, each with its source. A step that isn't here has no figure: say so, and never give a usual time from memory.",
  };
}

/**
 * Fields in a form that can't be misread. USCIS's posted time covers 8 cases in 10: a bare number of months was read out
 * as a median or an average even under a name that said so, so it goes as the words to say. The form's own page at USCIS
 * and its fee schedule were each given as the link for processing times, and USCIS's own medians as ours.
 */
const POSTED_TIME = "uscisPostedTime";
const RENAMED: Record<string, string> = { uscisPage: "formAndInstructionsAtUscis", feesSource: "feeScheduleAtUscis" };
const postedWords = (months: unknown) => (typeof months === "number" ? `8 in 10 decided within ${months} ${months === 1 ? "month" : "months"}` : null);
export function postedNamed(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(postedNamed);
  if (!value || typeof value !== "object") return value;
  const posted = "months" in value && "asPrinted" in value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([k, v]) => {
      if (k === "postedMonths" || (posted && k === "months")) return [[POSTED_TIME, postedWords(v)]];
      if (posted && k === "asPrinted" && typeof (value as { months: unknown }).months === "number") return [];
      if (k === "howLong" && Array.isArray(v)) return [["uscisOwnQuarterlyMedian", v]];
      return [[RENAMED[k] ?? k, postedNamed(v)]];
    }),
  );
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

// ── USCIS's own figures for a form ───────────────────────────────────────────

export interface FiguresAsk {
  form?: "I-130" | "I-140" | "I-485" | "I-129" | "I-589";
  visa?: string;
  premium?: boolean;
  thisMonth?: boolean;
  time?: string;
  family?: string;
}

const PREMIUM_ALONE = "This is premium processing alone. For approvals, denials, RFEs and what's waiting, ask again with the form and without premium.";

const TIME_ELSEWHERE = "Not in these counts. Asked how long, call uscisProcessingTimes with this form before answering.";

export async function uscisFigures(ask: FiguresAsk): Promise<Read> {
  const r = named8In10(await figuresFor(ask));
  const countsAlone = ask.form !== "I-129" && !ask.premium && !ask.time && !ask.family;
  return r.ok && countsAlone ? { ...r, data: { howLongItTakes: TIME_ELSEWHERE, ...r.data } } : r;
}

async function figuresFor({ form, visa, premium, thisMonth, time, family }: FiguresAsk): Promise<Read> {
  if (family) return readUscisQuarterlyFigures(family);
  if (time && form === "I-129") return readUscisRfeRates(visa ?? null, time);
  if (time) {
    // A time asked for the I-140 left its categories out, and the answer said USCIS doesn't publish them.
    const [decided, counts] = await Promise.all([readUscisDecisions(form ?? null, time), form === "I-140" ? part(i140Figures) : null]);
    if (!decided.ok || !counts) return decided;
    return { ...decided, data: { ...decided.data, newestQuarterByCategory: counts.data.quarter, evidenceRequests: counts.data.evidenceRequests } };
  }
  if (premium) {
    const [clock, counts] = await Promise.all([readUscisPremium(null), form === "I-140" ? i140Figures() : null]);
    if (!clock.ok) return clock;
    const said = { clock: premiumWords(form ?? "I-140"), ...clock.data };
    return counts?.ok ? { ...counts, data: { ...counts.data, premiumProcessing: said } } : { ...clock, data: { ...said, covers: PREMIUM_ALONE } };
  }
  if (thisMonth) {
    const month = await readUscisMonthSoFar(form ?? null);
    // Read out as "your kind of case", it was every kind of I-485.
    return month.ok ? { ...month, data: { ...month.data, covers: `Every ${month.data.form} together, whatever it was filed on.` } } : month;
  }
  if (form === "I-129") return readUscisRfeRates(visa ?? null);
  if (form === "I-130") return relativesNow();
  if (form === "I-589") return asylumFiguresNow();
  if (form === "I-485") return readUscisI485();
  return i140Figures();
}

/** The I-130's figures, opening with every petition waiting by kind of relative: "the backlog" was read off the net backlog. */
async function relativesNow(): Promise<Read> {
  const [where, offices] = await Promise.all([readUscisI130(), getI130Offices().catch(softFail("chat/i130.getI130Offices", null))]);
  if (!where.ok) return where;
  const all = offices?.total;
  const waitingNow = all
    ? {
        asOf: offices.quarterEnd,
        immediateRelatives: all.immediatePending,
        familyPreference: all.otherPending,
        every: all.pending,
        covers: "Every I-130 waiting for a decision. The net backlog is smaller: only cases past USCIS's own target time.",
      }
    : null;
  return { ...where, data: { waitingNow, ...where.data } };
}

/** The asylum offices' figures, opening with the newest quarter for every office together: by office they stop in 2024. */
async function asylumFiguresNow(): Promise<Read> {
  const [offices, rows] = await Promise.all([readUscisAsylum(), getUscisFormRows("I-589").catch(softFail("chat/asylum.getUscisFormRows", null))]);
  if (!offices.ok) return offices;
  const last = (rows ?? []).reduce((n, r) => Math.max(n, r.fy * 4 + r.quarter), 0);
  const newest = (rows ?? []).filter((r) => r.fy * 4 + r.quarter === last);
  const sum = (key: "approved" | "denied" | "completed" | "pending") => newest.reduce((n, r) => n + (r[key] ?? 0), 0);
  const line = newest[0] ? asylumDecidedLine({ quarter: quarterLabel(newest[0].fy, newest[0].quarter), granted: sum("approved"), refused: sum("denied"), completed: sum("completed") }) : null;
  const { byOffice, ...rest } = offices.data as Data & { byOffice?: { all?: unknown } & Data };
  const { all: _, ...each } = byOffice ?? {};
  // The workbook by office stops in 2024, and its own total for every office was answered with as the newest.
  return {
    ...offices,
    meta: { ...offices.meta, asOf: newest[0]?.quarterEnd ?? offices.meta.asOf, source: `${offices.meta.source} everyOfficeTogetherNow is from USCIS's newest quarterly file, and it's the answer unless one office is named.` },
    data: { everyOfficeTogetherNow: line, waitingNow: newest[0] ? `${formatInt(sum("pending"))} at the end of ${quarterLabel(newest[0].fy, newest[0].quarter)}.` : null, ...rest, ...(byOffice ? { oneOfficeInLate2024: line ? each : byOffice } : {}) },
  };
}

type Quarter = { subtypes?: { approved: number | null; denied: number | null }[] };

/** The I-140's counts with the denied share worked out, and how many people said they got an RFE: USCIS's files don't. */
async function i140Figures(): Promise<Read> {
  const [counts, people] = await Promise.all([readUscisI140(), part(() => readTimelines({}))]);
  if (!counts.ok) return counts;
  const quarter = counts.data.quarter as Quarter | null | undefined;
  const all = (key: "approved" | "denied") => (quarter?.subtypes ?? []).reduce((n, s) => n + (s[key] ?? 0), 0);
  const denied = (s: { approved: number | null; denied: number | null }) => ({ ...s, deniedShare: s.approved === null || s.denied === null ? null : deniedShareOfDecisions(s.approved, s.denied) });
  const asked = ((people?.data.i140 ?? []) as I140Summary[]).filter((g) => g.rfeShare !== null && g.rfeOf);
  return {
    ...counts,
    data: {
      ...counts.data,
      ...(quarter?.subtypes ? { quarter: { ...quarter, allCategories: denied({ approved: all("approved"), denied: all("denied") }), subtypes: quarter.subtypes.map(denied) } } : {}),
      // Left to memory, an NIW's 45 business days were called calendar days.
      premiumProcessing: premiumWords("I-140"),
      evidenceRequests: {
        says: asked.length
          ? asked.map((g) => `${g.category}, ${PREMIUM_LABELS[g.premium].toLowerCase()}: ${formatShareOf(g.rfeShare!, 1)} of the ${formatInt(g.rfeOf!)} people's cases decided in ${g.windowDays} days got an RFE or a notice of intent to deny.`)
          : "No figure. Say so, and give no usual share from memory.",
        basis: "USCIS's files give no RFE count for the I-140. These are people's own reports, so say they're from a small group who chose to share.",
        ...(people && asked.length ? { source: people.meta.source, asOf: people.meta.asOf } : {}),
      },
    },
  };
}

// ── A visa bulletin, and one person's place in its line ──────────────────────

export interface BulletinAsk {
  month?: string;
  category?: string;
  country?: string;
  priorityDate?: string;
}

/** The bulletin's own row for a category as people say it: "EB-2", "NIW", "EB-1A", "F2A", "EB-3 other workers". */
export function bulletinRow(raw: string): string | null {
  const said = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (said.includes("NIW") || said.includes("NATIONALINTEREST")) return "EB2";
  if (said.includes("OTHERWORKER") || said === "EB3OTHER") return "EW3";
  const row = /^(EB5R|EB5HU|EB5I|EB[1-5]|EW3|CRW|F1|F2A|F2B|F3|F4)/.exec(said)?.[1] ?? null;
  return row && isAlertCategory(row) ? row : null;
}
/** The four countries with lines of their own; every other is in the rest-of-world line. */
const lineCountry = (raw: string) => {
  const said = raw.toLowerCase();
  return (["india", "china", "philippines", "mexico"] as const).find((c) => said.includes(c)) ?? "worldwide";
};

const COUNTED_LINES: ReadonlySet<string> = new Set<LineCategory>(["EB2", "EB3", "EW3"]);

/** Where a date said in the chat stands on both charts, and the people ahead of it where they're counted. */
async function placeInLine({ category, country, priorityDate }: { category: string; country: string; priorityDate: string }): Promise<Data> {
  const row = bulletinRow(category);
  if (!row) return { note: `"${category}" isn't one of the visa bulletin's categories: EB-1 to EB-5, F1, F2A, F2B, F3 or F4. An immediate relative of a US citizen waits in no line.` };
  const line = { set: isFamilyLine(row) ? "family" : "employment", category: row, country: lineCountry(country) } as CaseBulletinLine;
  const [reading, ahead] = await Promise.all([
    readBulletinLine(line),
    COUNTED_LINES.has(row) ? readLine({ category: row as LineCategory, country: line.country, priorityDate }) : null,
  ]);
  const people = ahead ? peopleAheadOf(ahead) : null;
  const standing = lineStanding({ priorityDate, line, path: null, i485Filed: false }, reading, easternDay(), people);
  return {
    ...standing,
    ...(people && ahead?.kind === "estimate"
      ? {
          whenApproval: `About ${yearsText(people.peopleAhead.low / people.perYear, people.peopleAhead.high / people.perYear)} years at the pace of fiscal ${people.fy}, when the line got ${formatInt(people.perYear)} green cards. The yearly number moves, so it's a rough guide and no date.`,
          basis: `An estimate from USCIS's counts as of ${longDate(ahead.awaitingAsOf) ?? monthYear(ahead.awaitingAsOf) ?? ahead.awaitingAsOf} and the State Department's visas.`,
        }
      : {}),
    page: COUNTED_LINES.has(row) ? `${SITE_URL}/tools/i485-queue-position` : `${SITE_URL}${linePath(row, line.country)}`,
  };
}

export async function bulletin(ask: BulletinAsk): Promise<Read> {
  const read = (await readBulletin(ask.month ?? null)) as Read;
  if (!read.ok || !ask.category || !ask.country || !ask.priorityDate) return read;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ask.priorityDate)) return { ...read, data: { ...read.data, placeInLine: { note: "priorityDate must be YYYY-MM-DD." } } };
  return { ...read, data: { ...read.data, placeInLine: await placeInLine({ category: ask.category, country: ask.country, priorityDate: ask.priorityDate }) } };
}

// ── A consulate, or how soon each one gives a temporary visa's interview ─────

export interface ConsulatesAsk {
  slug?: string;
  interviewFor?: (typeof NEXT_INTERVIEWS)[number]["id"];
}

/** Consulates named beside the shortest wait, which dozens share, and at the longest end. */
const NAMED = 10;
const LONGEST = 5;

/** A consulate's line in words: its bare month was read out as a priority date. */
function schedulingWords(cells: unknown): string[] | null {
  const held = cells as Partial<Record<IvCategory, { asPrinted: string; month: string | null; monthsBehind: number | null }>> | null;
  return held
    ? IV_CATEGORIES.flatMap((c) => {
        const cell = held[c];
        if (!cell) return [];
        const behind = cell.monthsBehind ? `, ${countWords(cell.monthsBehind, "month")} behind` : "";
        return cell.month
          ? [`${IV_CATEGORY_LABEL[c]} cases: interviews go to those whose papers were all in (documentarily complete) in ${monthYear(cell.month)}${behind}. That month is never a priority date or an interview date.`]
          : [`${IV_CATEGORY_LABEL[c]} cases: State prints "${cell.asPrinted}".`];
      })
    : null;
}

export async function consulates({ slug, interviewFor }: ConsulatesAsk): Promise<Read> {
  if (slug) {
    const one = await readConsulate(slug);
    if (!one.ok) return one;
    const pause = one.data.interviewPause as { status: string; scope: string; sinceAsSaid: string } | null | undefined;
    const paused = pause?.status === "paused" ? [`Say this first: most immigrant visa interviews are paused ${pause.scope} since ${pause.sinceAsSaid}, with no end date given.`] : [];
    const line = schedulingWords(one.data.scheduling);
    return { ...one, data: { ...one.data, scheduling: line ? [...paused, ...line] : null } };
  }
  const kind = NEXT_INTERVIEWS.find((k) => k.id === interviewFor);
  if (!kind) return readConsulates();
  const waits = await getVisaWaits();
  const asOf = waits?.readings.at(-1);
  if (!waits || !asOf) return { ok: false, status: 503, code: "unavailable", message: "State's table of visa interview waits couldn't be read just now." };
  const timed = waits.newest
    .filter((c) => c.measure === "next" && c.visaClass === kind.visaClass && c.days !== null)
    .sort((a, b) => a.days! - b.days! || a.post.localeCompare(b.post));
  const said = (cells: typeof timed) => cells.map((c) => `${c.post}: ${waitWords(c).toLowerCase()}`);
  const soonest = timed.filter((c) => c.days === timed[0]?.days);
  const askedMost = new Set(FEATURED.flatMap((f) => f.posts));
  return {
    ok: true,
    data: {
      visa: `${kind.label} (${kind.visaClass.replaceAll(",", ", ")})`,
      consulatesWithAFigure: timed.length,
      shortest: soonest.length ? `${waitWords(soonest[0]!)} at ${soonest.length} consulates, among them ${soonest.slice(0, NAMED).map((c) => c.post).join(", ")}.` : null,
      whereMostPeopleAsk: said(timed.filter((c) => askedMost.has(c.post))),
      longest: said(timed.slice(-LONGEST).reverse()),
      howToSay: "The wait for the next interview appointment, as State printed it, for every visa of this kind together. A consulate may see only people who live in its country: say to check that first.",
    },
    meta: { source: "U.S. Department of State: Global Visa Wait Times, its newest monthly table.", asOf, url: `${SITE_URL}/visa-wait-times` },
  };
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
