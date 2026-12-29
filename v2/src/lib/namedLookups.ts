/**
 * What a place, a form or a job is asked for by name, read and worded once: an office, a form's posted time, a
 * consulate, a job's wage levels, premium processing. The Telegram bot's lookups (/api/telegram-lookup) and the
 * extension's (/api/extension/figures) both answer from here, so the two can never say different things.
 *
 * A reading the answer needs that fails throws; one it can do without is left out.
 */
import type { LookupAnswer } from "@convex/lib/telegramLookup";
import type { RecordsAsk } from "@convex/lib/telegramRecords";
import { lookUpCourt } from "@/lib/courtAnswer";
import { getConsularIndex, getWorkPosts } from "@/lib/db/consularPosts";
import { getCbpEncounters } from "@/lib/db/cbpEncounters";
import { getEoirCourts } from "@/lib/db/eoirCourts";
import { getIceDetention } from "@/lib/db/iceDetention";
import { postNiv, type PostNiv } from "@/lib/db/nivIssuances";
import { storedWageLevels, wageAreas } from "@/lib/db/reference";
import { getOfficeSummary, getReportedSummary } from "@/lib/db/reportedSummary";
import { findSoc } from "@/lib/db/socTitles";
import { getTpsApplications } from "@/lib/db/uscisFigures";
import { getI130OfficeQuarters, getI485OfficeQuarters, getN400OfficeQuarters, getUscisFormQuarter } from "@/lib/db/uscisQuarterly";
import { getOpenOdds, getTwoWeeks } from "@/lib/db/uscisDecisions";
import { getPostedHistory, getPostedPair, getUscisPosted } from "@/lib/db/uscisPosted";
import { FAMILY_I485 } from "@/lib/uscisPosted";
import { getSampleMonths, getSamplePremium } from "@/lib/db/uscisSample";
import { issuedByPauseGroup } from "@/lib/db/visaIssuances";
import { getVisaHolds } from "@/lib/db/visaHolds";
import { getVisaWaits, type VisaWaits } from "@/lib/db/visaWaits";
import { warnMonth } from "@/lib/db/warn";
import { refusalSummary, refusalsYear } from "@/lib/db/visaRefusals";
import { SEVENTY_FIVE_KEYS } from "@/lib/consular/facts";
import { PAUSE_CHART_FROM, type SeventyFiveMonth } from "@/lib/consular/seventyFive";
import type { PremiumClocksDoc } from "@/lib/premiumSample";
import { easternDay } from "@/lib/time";
import { softFail } from "@/lib/softRead";
import { lookUpWages, premiumAnswer } from "@/lib/telegramFigures";
import { recordsAnswer } from "@/lib/telegramRecords";
import { filingMonthAnswer, refusalsAnswer, tpsAnswer, formAsked, formLately, formTimeAnswer, inSeventyFive, lookUpConsulate, lookUpOffice, type ConsulateExtras, type ConsulateRow, type OfficeReadings } from "@/lib/telegramLookup";
import type { PlaceSummary, ReportedSummary } from "@/lib/reportedSummary";
import type { OfficeFormRows } from "@/lib/officeFormCounts";
import { isCenter, type UscisOffice } from "@/lib/uscisOffices";
import { seriesYearFor } from "@/lib/wageLevels";
import { holdsAt, postHoldWords, type VisaHolds } from "@/lib/visaHolds";
import { topGrounds } from "@/lib/visaRefusals";
import { pickFormRow } from "@/lib/uscisQuarterlyShape";
import { nextInterviews } from "@/lib/visaWaits";

/** One office's readings: USCIS's posted times and quarterly file are the answer and throw; the rest it does without. */
async function officeReadings(o: UscisOffice): Promise<OfficeReadings> {
  const [posted, ownPosted, summary, quarters] = await Promise.all([
    getUscisPosted(),
    getPostedHistory("I-485", FAMILY_I485, o.code).catch(softFail<[string, number][]>("telegram-lookup.ownPosted", [])),
    getOfficeSummary(o.code).catch(softFail<PlaceSummary | null>("telegram-lookup.summary", null)),
    getI485OfficeQuarters(),
  ]);
  // Citizenship and the I-130s are a line each: a failed read leaves its line out.
  const [n400, i130] = isCenter(o)
    ? [null, null]
    : await Promise.all([
        getN400OfficeQuarters(o.code).catch(softFail<OfficeFormRows | null>("telegram-lookup.n400", null)),
        getI130OfficeQuarters(o.code).catch(softFail<OfficeFormRows | null>("telegram-lookup.i130", null)),
      ]);
  return { posted, ownPosted, summary, quarters, n400, i130 };
}

/** The lines beside a consulate's scheduling: one that can't be read is left out. */
async function consulateExtras(p: ConsulateRow): Promise<ConsulateExtras> {
  const [niv, refusals, holds, waits, seventyFive] = await Promise.all([
    postNiv(p.key).catch(softFail<PostNiv | null>("telegram-lookup.niv", null)),
    worldwideRefusals().catch(softFail<ConsulateExtras["refusals"]>("telegram-lookup.refusals", null)),
    getVisaHolds().catch(softFail<VisaHolds | null>("telegram-lookup.holds", null)),
    p.work ? getVisaWaits().catch(softFail<VisaWaits | null>("telegram-lookup.waits", null)) : null,
    !p.work && inSeventyFive(p.slug) ? issuedByPauseGroup(SEVENTY_FIVE_KEYS, PAUSE_CHART_FROM).catch(softFail<SeventyFiveMonth[] | null>("telegram-lookup.seventyFive", null)) : null,
  ]);
  const here = holdsAt(holds, p.slug);
  return { niv, refusals, seventyFive, hold: here ? postHoldWords(here) : null, waits: waits ? nextInterviews(waits, p.slug) : null };
}

/** Every consulate the bot can name: State's immigrant visa list, then the ones with work and visitor visas alone. */
async function consulates() {
  const [index, work] = await Promise.all([getConsularIndex(), getWorkPosts()]);
  return { ...index, posts: [...index.posts, ...work.map((p) => ({ ...p, now: null, issued: null, employment: null, work: true }))] };
}

/** State's newest year of refusals, worldwide: the total and the ground with the most immigrant visa findings. */
async function worldwideRefusals(): Promise<ConsulateExtras["refusals"]> {
  const summary = await refusalSummary();
  if (!summary || summary.newest === null) return null;
  const totals = summary.totals[String(summary.newest)];
  if (!totals) return null;
  const top = topGrounds(await refusalsYear(summary.newest), "ivFound", 1)[0];
  return { fy: summary.newest, immigrantFindings: totals.iv_found, top: top ? { code: top.code, found: top.ivFound! } : null };
}

/** "/office I-130": the posted time, and a read that found no posting at all is a failed read, never "no time". */
async function formTime(page: NonNullable<ReturnType<typeof formAsked>>) {
  const [posted, pair, sample, weeks, reported] = await Promise.all([
    getUscisPosted(),
    getPostedPair(page.form).catch(softFail("telegram-lookup.pair", null)),
    getSampleMonths().catch(softFail("telegram-lookup.sample", null)),
    getTwoWeeks().catch(softFail("telegram-lookup.weeks", null)),
    // The I-765 names students' work permits, which USCIS's posting doesn't time apart from the reports.
    page.form === "I-765" ? getReportedSummary().catch(softFail<ReportedSummary | null>("telegram-lookup.reported", null)) : null,
  ]);
  if (!posted) throw new Error("no USCIS posting could be read");
  return formTimeAnswer(page, posted, easternDay(), formLately(page.form, { pair, sample, weeks, reported }));
}

/** "I-485 November 2025": where that month's online cases stand. No sample at all is a failed read, never an empty month. */
export async function filingMonth(asked: { form: string; month: string }) {
  const [sample, odds] = await Promise.all([getSampleMonths(), getOpenOdds().catch(softFail("telegram-lookup.odds", null))]);
  if (!sample) throw new Error("no filing month figures could be read");
  return filingMonthAnswer(asked.form, asked.month, sample, odds);
}

/** "/court Miami": no court document at all is a failed read, never "no such court". */
export async function court(asked: string) {
  const courts = await getEoirCourts();
  if (!courts) throw new Error("no immigration court figures could be read");
  return lookUpCourt(asked, courts);
}

/** "/records layoffs October 2026": the list's figures for the month, as its page and the search give them. */
export async function records(asked: RecordsAsk) {
  const today = easternDay();
  return recordsAnswer(asked, today, { detention: getIceDetention, border: getCbpEncounters, layoffs: (month) => warnMonth(month, today), courts: getEoirCourts });
}

/** "/tps": no figure at all is a failed read; the median's own file can be done without. */
export async function tps() {
  const [applications, quarter] = await Promise.all([
    getTpsApplications(),
    getUscisFormQuarter().catch(softFail("telegram-lookup.tpsMedian", null)),
  ]);
  const row = quarter ? pickFormRow(quarter.forms, { form: "I-821" }) : null;
  const answer = tpsAnswer(applications, row?.medianMonths ? { quarterEnd: quarter!.quarterEnd, medianMonths: row.medianMonths } : null);
  if (!answer) throw new Error("no TPS application figures could be read");
  return answer;
}

/** "/refusals": no table is a failed read, never "no refusals". */
export async function refusals() {
  const summary = await refusalSummary();
  const fy = summary?.newest ?? null;
  const answer = fy === null ? null : refusalsAnswer(fy, await refusalsYear(fy));
  if (!answer) throw new Error("no visa refusal figures could be read");
  return answer;
}

/** What /wages reads: the areas of DOL's newest wage file, the job's code, and that code's levels there. */
function wageReads(): Parameters<typeof lookUpWages>[1] {
  const seriesYear = seriesYearFor(easternDay());
  return {
    seriesYear,
    areas: () => wageAreas(seriesYear),
    levels: (soc, area) => storedWageLevels(soc, area, seriesYear),
    job: async (title) => {
      const found = await findSoc(title);
      // The title's most filed code, as the job code finder leads with it; a typed code is itself.
      if (found.code) return { soc: found.code.soc, title: found.code.title };
      const named = found.titles[0];
      if (named?.codes[0]) return { soc: named.codes[0].soc, title: named.title };
      return found.codes[0] ? { soc: found.codes[0].soc, title: found.codes[0].title } : null;
    },
  };
}

/** The lookups by name both the bot and the extension answer. An office's words can be a form's ("I-130"): its posted time. */
export type NamedKind = "office" | "consulate" | "wages" | "premium";

export async function answerNamed(kind: NamedKind, q: string): Promise<LookupAnswer> {
  if (kind === "office") {
    const form = formAsked(q);
    return form ? formTime(form) : lookUpOffice(q, officeReadings);
  }
  if (kind === "consulate") return lookUpConsulate(q, await consulates(), consulateExtras);
  if (kind === "wages") return lookUpWages(q, wageReads());
  return premiumAnswer(q, await getSamplePremium().catch(softFail<PremiumClocksDoc | null>("telegram-lookup.premium", null)));
}
