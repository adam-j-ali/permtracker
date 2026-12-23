/**
 * The Telegram bot's lookups (/office, /nvc, /consulate, /wages, /premium, /approvals, /court): which place the chat's words name, and its figures worded
 * from the same readings its page prints (src/lib/telegramLookup.ts). Convex asks with the site's shared secret, as it
 * asks /api/telegram-daily, after charging the chat and the lookups' own day's pool (convex/telegramLookup.ts), and
 * sends the answer. It reads, never writes.
 *
 * The secret first, then the body's shape (a known kind, words no longer than the kind allows), before any
 * read. A reading the answer needs that fails answers 503, so the bot says it couldn't be read, never "no such
 * place"; a reading it can do without (people's reports, an office's own family-based time) is left out instead.
 */

import { NextResponse } from "next/server";

import { readApprovalsAsk } from "@convex/lib/telegramApprovals";
import { LOOKUP_KINDS, lookupWordsMax, readMonthWords, type LookupKind } from "@convex/lib/telegramLookup";
import { lookUpCourt } from "@/lib/courtAnswer";
import { getConsularIndex, getWorkPosts } from "@/lib/db/consularPosts";
import { getEoirCourts } from "@/lib/db/eoirCourts";
import { postNiv, type PostNiv } from "@/lib/db/nivIssuances";
import { doc } from "@/lib/db/publicData";
import { storedWageLevels, wageAreas } from "@/lib/db/reference";
import { getOfficeSummary } from "@/lib/db/reportedSummary";
import { findSoc } from "@/lib/db/socTitles";
import { getI130OfficeQuarters, getI485OfficeQuarters, getN400OfficeQuarters } from "@/lib/db/uscisQuarterly";
import { getFormDecisions, getMonthSoFar, getTwoWeeks } from "@/lib/db/uscisDecisions";
import { getPostedHistory, getPostedPair, getUscisPosted } from "@/lib/db/uscisPosted";
import { getSampleMonths, getSamplePremium } from "@/lib/db/uscisSample";
import { getVisaHolds } from "@/lib/db/visaHolds";
import { getVisaWaits, type VisaWaits } from "@/lib/db/visaWaits";
import { refusalSummary, refusalsYear } from "@/lib/db/visaRefusals";
import type { PremiumClocksDoc } from "@/lib/premiumSample";
import { secretMatches } from "@/lib/secretMatch";
import { easternDay } from "@/lib/time";
import { softFail } from "@/lib/softRead";
import { approvalsAnswer } from "@/lib/telegramApprovals";
import { lookUpWages, premiumAnswer } from "@/lib/telegramFigures";
import { filingMonthAnswer, formAsked, formLately, formTimeAnswer, lookUpConsulate, lookUpOffice, nvcAnswer, type ConsulateExtras, type ConsulateRow, type NvcReadingLike, type OfficeReadings } from "@/lib/telegramLookup";
import type { PlaceSummary } from "@/lib/reportedSummary";
import type { OfficeFormRows } from "@/lib/officeFormCounts";
import { isCenter, type UscisOffice } from "@/lib/uscisOffices";
import { seriesYearFor } from "@/lib/wageLevels";
import { holdsAt, postHoldWords, type VisaHolds } from "@/lib/visaHolds";
import { topGrounds } from "@/lib/visaRefusals";
import { nextInterviews } from "@/lib/visaWaits";

/** A body is a kind and a few words: anything longer isn't one. */
const BODY_MAX = 1024;

async function readAsk(request: Request): Promise<{ kind: LookupKind; q: string } | null> {
  let body: unknown;
  try {
    // A body that can't be read, is too long or isn't JSON is no lookup.
    const raw = await request.text();
    if (!raw || raw.length > BODY_MAX) return null;
    body = JSON.parse(raw);
  } catch {
    return null;
  }
  const { kind, q } = (typeof body === "object" && body !== null ? body : {}) as { kind?: unknown; q?: unknown };
  if (typeof kind !== "string" || !(LOOKUP_KINDS as readonly string[]).includes(kind)) return null;
  const words = typeof q === "string" ? q.trim() : "";
  if (words.length > lookupWordsMax(kind as LookupKind) || (kind !== "nvc" && !words)) return null;
  return { kind: kind as LookupKind, q: words };
}

/** One office's readings: USCIS's posted times and quarterly file are the answer and throw; the rest it does without. */
async function officeReadings(o: UscisOffice): Promise<OfficeReadings> {
  const [posted, ownPosted, summary, quarters] = await Promise.all([
    getUscisPosted(),
    getPostedHistory("I-485", "131A-FAM", o.code).catch(softFail<[string, number][]>("telegram-lookup.ownPosted", [])),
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
  const [niv, refusals, holds, waits] = await Promise.all([
    postNiv(p.key).catch(softFail<PostNiv | null>("telegram-lookup.niv", null)),
    worldwideRefusals().catch(softFail<ConsulateExtras["refusals"]>("telegram-lookup.refusals", null)),
    getVisaHolds().catch(softFail<VisaHolds | null>("telegram-lookup.holds", null)),
    p.work ? getVisaWaits().catch(softFail<VisaWaits | null>("telegram-lookup.waits", null)) : null,
  ]);
  const here = holdsAt(holds, p.slug);
  return { niv, refusals, hold: here ? postHoldWords(here) : null, waits: waits ? nextInterviews(waits, p.slug) : null };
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
  const [posted, pair, sample, weeks] = await Promise.all([
    getUscisPosted(),
    getPostedPair(page.form).catch(softFail("telegram-lookup.pair", null)),
    getSampleMonths().catch(softFail("telegram-lookup.sample", null)),
    getTwoWeeks().catch(softFail("telegram-lookup.weeks", null)),
  ]);
  if (!posted) throw new Error("no USCIS posting could be read");
  return formTimeAnswer(page, posted, easternDay(), formLately(page.form, { pair, sample, weeks }));
}

/** "I-485 November 2025": where that month's online cases stand. No sample at all is a failed read, never an empty month. */
async function filingMonth(asked: { form: string; month: string }) {
  const sample = await getSampleMonths();
  if (!sample) throw new Error("no filing month figures could be read");
  return filingMonthAnswer(asked.form, asked.month, sample);
}

/** "/court Miami": no court document at all is a failed read, never "no such court". */
async function court(asked: string) {
  const courts = await getEoirCourts();
  if (!courts) throw new Error("no immigration court figures could be read");
  return lookUpCourt(asked, courts);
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

export async function POST(request: Request): Promise<NextResponse> {
  if (!(await secretMatches(request.headers.get("x-revalidate-secret"), process.env.REVALIDATE_SECRET))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const ask = await readAsk(request);
  if (!ask) return NextResponse.json({ error: "A lookup is a kind and the words naming the place." }, { status: 400 });
  const approvals = ask.kind === "approvals" ? readApprovalsAsk(ask.q, easternDay()) : null;
  if (ask.kind === "approvals" && !approvals) return NextResponse.json({ error: "Approvals are counted one form at a time." }, { status: 400 });
  const month = ask.kind === "month" ? readMonthWords(ask.q) : null;
  if (ask.kind === "month" && !month) return NextResponse.json({ error: "A filing month is a form and a month." }, { status: 400 });
  try {
    const form = ask.kind === "office" ? formAsked(ask.q) : null;
    const answer = approvals
      ? await approvalsAnswer(approvals, { month: getMonthSoFar, decisions: getFormDecisions })
      : month
        ? await filingMonth(month)
      : form
        ? await formTime(form)
        : ask.kind === "office"
          ? await lookUpOffice(ask.q, officeReadings)
          : ask.kind === "consulate"
            ? await lookUpConsulate(ask.q, await consulates(), consulateExtras)
            : ask.kind === "wages"
              ? await lookUpWages(ask.q, wageReads())
              : ask.kind === "premium"
                ? premiumAnswer(ask.q, await getSamplePremium().catch(softFail<PremiumClocksDoc | null>("telegram-lookup.premium", null)))
                : ask.kind === "court"
                  ? await court(ask.q)
                  : nvcAnswer((await doc<{ readings?: NvcReadingLike[] }>("nvc_timeframes"))?.readings?.[0] ?? null);
    return NextResponse.json({ answer }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    softFail(`telegram-lookup.${ask.kind}`, null)(error);
    return NextResponse.json({ error: "The figures couldn't be read just now." }, { status: 503 });
  }
}
