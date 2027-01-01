import "server-only";

import type { BarRow } from "@/components/data/BarRows";
import { getEoirCourts } from "@/lib/db/eoirCourts";
import { getOfficialHeadlines, type OfficialHeadline } from "@/lib/db/officialHeadlines";
import { getPermLine } from "@/lib/db/permLine";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { doc, getEntitySeed, getFreshness, type StateStat, type WageLadder } from "@/lib/db/publicData";
import { getPwdLine } from "@/lib/db/pwdDayQueue";
import { getRecruitmentSummary, type RecruitmentSummary } from "@/lib/db/recruitment";
import { getSevpLists, type SevpList } from "@/lib/db/sevpEmployers";
import type { EoirDoc } from "@/lib/eoirCourts";
import { describeDisclosureFiles } from "@/lib/disclosureFiles";
import { formatMonth } from "@/lib/dolFormat";
import { dolNow, type DolNow } from "@/lib/dolNow";
import type { TrendSeries } from "@/lib/figureTrend";
import { formatDollars, formatInt, formatShareOf } from "@/lib/format";
import { bulletinHeadline } from "@/lib/homeHeadlines";
import { N400_EARLY_FILING_DAYS, NATURALIZATION_RESIDENCE_YEARS, type BulletinMonth } from "@/lib/perm";
import type { PwdLine } from "@/lib/pwdLine";
import { LEAD_BANDS } from "@/lib/recruitmentRecord";
import type { StepGroup } from "@/lib/reportedSummary";
import { softFail } from "@/lib/softRead";
import { answerOf } from "@/lib/stepAnswer";
import type { DataGroup } from "@/lib/siteMap";
import { stateName } from "@/lib/usStateNames";
import { longDate } from "@convex/lib/months";

/**
 * Each group's preview on the hub (/today, "Every page, step by step"), read from the same readers the group's own
 * page uses: the road's steps from the agency headlines the homepage and each step's page share
 * (officialHeadlines.ts, answerOf), DOL's month through dolNow, and the rest from the one document each page reads.
 * Every reading carries its date. A read that fails leaves its group out, and the card then shows its question alone,
 * never a zero or an old picture.
 */
export interface TourReading {
  /** The page the figure is read from, where it isn't the group's main page. */
  href?: string;
  /** The answer, verdict first, as a sentence. */
  answer?: string;
  /** The figure, as printed, and what it counts. */
  figure?: { value: string; label: string };
  /** The figure's recent history, drawn as a small line coloured by meaning. */
  trend?: TrendSeries;
  /** A few bars that show the answer at a glance. */
  bars?: { label: string; rows: BarRow[] };
  /** When it was true and whose figure it is. */
  when: string;
}

export interface TourInputs {
  heads: Partial<Record<StepGroup, OfficialHeadline>>;
  months: readonly BulletinMonth[];
  pwdLine: PwdLine | null;
  dol: DolNow;
  recruitment: RecruitmentSummary | null;
  disclosure: { byState?: StateStat[]; uniqueCases?: number; wageLadder?: WageLadder | null; sourceFiles?: string[] } | null;
  courts: EoirDoc | null;
  sevp: readonly SevpList[];
  /** The busiest sponsors by filings and how many have a page, as the employers index reads them. */
  employers: { rows: readonly { slug: string; name: string; total: number }[]; total: number } | null;
  /** The month DOL's newest disclosure file runs through, "YYYY-MM" or longer. */
  filesThrough: string | null;
}

/** Whose a headline is, in the words the homepage's road uses. */
const whose = (h: OfficialHeadline) => (h.kind === "official" ? "the agency's figure" : "our count");

/** A headline that is its own answer: its figure, its history and its date. */
function headline(h: OfficialHeadline | undefined, href?: string): TourReading | undefined {
  if (!h) return undefined;
  return { href: href ?? h.href, figure: { value: h.value, label: h.label }, trend: h.trend, when: `${h.when}, ${whose(h)}` };
}

/** The wage percentiles in words a reader knows. */
const LADDER = [
  ["p10", "1 in 10 offers are under"],
  ["p25", "1 in 4 are under"],
  ["p50", "Half are under"],
  ["p75", "3 in 4 are under"],
  ["p90", "9 in 10 are under"],
] as const;

export function tourReadings(i: TourInputs): Partial<Record<DataGroup, TourReading>> {
  const out: Partial<Record<DataGroup, TourReading>> = {};
  const { heads } = i;

  // Every case waiting at DOL, the count the case status page and the homepage print.
  if (heads.perm) {
    out["Your case"] = { ...headline(heads.perm, "/perm-case-status")!, trend: undefined };
  }

  if (heads.pwd || i.pwdLine) {
    const a = heads.pwd ? answerOf("pwd", heads.pwd) : null;
    const day = i.pwdLine ? longDate(i.pwdLine.day) : null;
    const checked = heads.pwd ? `${heads.pwd.when}, ${whose(heads.pwd)}` : i.pwdLine ? `Checked ${longDate(i.pwdLine.asOf)}, our count` : null;
    if (checked && (a || day)) {
      out["Wage request"] = {
        answer: day ? `DOL is deciding PERM wage requests filed on ${day}` : undefined,
        figure: a ? { value: a.value, label: a.label } : undefined,
        trend: a?.trend,
        when: checked,
      };
    }
  }

  const r = i.recruitment;
  const asOf = r ? longDate(r.asOf) : null;
  if (r && r.lead.firstStep && asOf) {
    const total = r.leadBands.reduce((s, b) => s + b.n, 0);
    out.Recruitment = {
      answer: `Half of employers start recruiting ${formatInt(r.lead.firstStep.p50)} days or more before filing`,
      bars:
        total > 0
          ? {
              label: "Cases by days from the first recruitment step to filing",
              rows: LEAD_BANDS.map((b) => {
                const n = r.leadBands.find((x) => x.id === b.id)?.n ?? 0;
                return { key: b.id, label: `${b.label} before filing`, value: n, text: formatShareOf(n, total), tone: "blue" as const };
              }).filter((row) => row.value > 0),
            }
          : undefined,
      when: `DOL's decided cases through ${asOf}`,
    };
  }

  // The month DOL is deciding leads, by our own check when there is one (dolNow), the wait under it.
  const permWait = heads.perm ? answerOf("perm", heads.perm) : null;
  const permWhen = i.dol.checkedOn
    ? `Checked ${i.dol.checkedOn}, our count`
    : i.dol.asOf
      ? `DOL's table of ${i.dol.asOf}, the agency's figure`
      : heads.perm
        ? `${heads.perm.when}, ${whose(heads.perm)}`
        : null;
  if (permWhen && (i.dol.frontier || permWait)) {
    out.PERM = {
      href: "/perm-queue",
      answer: i.dol.frontier ? `DOL is deciding cases filed in ${i.dol.frontier}` : undefined,
      figure: permWait ? { value: permWait.value, label: permWait.label } : undefined,
      trend: permWait?.trend,
      when: permWhen,
    };
  }

  const i140 = headline(heads.i140);
  if (i140) out["I-140"] = i140;
  const bulletin = headline(bulletinHeadline(i.months) ?? undefined);
  if (bulletin) out["Visa availability"] = bulletin;
  const i485 = headline(heads.i485);
  if (i485) out["I-485"] = i485;
  const consular = headline(heads.consular);
  if (consular) out["Consular processing"] = consular;
  const h1b = headline(heads.h1b);
  if (h1b) out["Other visas"] = h1b;

  // The citizenship calculator's answer is a rule, not a reading: its own constants, so the two can't differ.
  const years = NATURALIZATION_RESIDENCE_YEARS;
  out["After the green card"] = {
    answer: `${N400_EARLY_FILING_DAYS} days before the ${years.five}-year mark on your card, or the ${years.three}-year mark if you're married to a U.S. citizen`,
    when: "The rule in 8 CFR 334.2(b), counted as USCIS counts it",
  };

  // Every sponsor with a page, and the busiest, dated by the month DOL's newest file runs through, as the index says it.
  const through = formatMonth(i.filesThrough?.slice(0, 7));
  const sponsors = i.employers;
  if (sponsors && sponsors.total > 0 && sponsors.rows.length > 0 && through) {
    out["Employers and firms"] = {
      answer: `${formatInt(sponsors.total)} sponsors are in DOL's files, each with its own page`,
      bars: {
        label: "The sponsors with the most PERM filings",
        rows: sponsors.rows.slice(0, 3).map((e) => ({ key: e.slug, label: e.name, value: e.total, text: formatInt(e.total), tone: "blue" as const })),
      },
      when: `DOL's files through ${through}`,
    };
  }

  // DOL's disclosure files, as the state and wage pages read them, dated by the fiscal years the files cover.
  const d = i.disclosure;
  const files = d?.sourceFiles?.length ? `DOL's files for ${describeDisclosureFiles(d.sourceFiles)}` : null;
  const states = [...(d?.byState ?? [])].filter((s) => s.total > 0).sort((a, b) => b.total - a.total);
  const top = states[0];
  if (files && top && d?.uniqueCases) {
    out.Breakdowns = {
      answer: `${stateName(top.state)} has the most PERM cases, ${formatShareOf(top.total, d.uniqueCases)} of them`,
      bars: {
        label: "PERM cases by worksite state",
        rows: states.slice(0, 4).map((s) => ({ key: s.state, label: stateName(s.state), value: s.total, text: formatInt(s.total), tone: "blue" as const })),
      },
      when: files,
    };
  }
  const ladder = d?.wageLadder;
  if (files && ladder?.p50) {
    out.Wages = {
      answer: `Half of certified PERM offers are ${formatDollars(ladder.p50)} a year or more`,
      bars: {
        label: "Certified PERM offers, from low to high",
        rows: LADDER.flatMap(([k, label]) => {
          const v = ladder[k];
          return v ? [{ key: k, label, value: v, text: formatDollars(v), tone: "blue" as const }] : [];
        }),
      },
      when: `${files}, ${formatInt(ladder.count)} offers`,
    };
  }

  const c = i.courts;
  const courtsDay = c ? longDate(c.as_of) : null;
  if (c && courtsDay && c.national.pending > 0) {
    const fy = String(c.fy);
    const received = c.national.received_by_fy[fy];
    const decided = c.national.completed_by_fy[fy];
    out["Asylum, TPS and DACA"] = {
      answer: `${formatInt(c.national.pending)} cases are waiting in the immigration courts`,
      bars:
        received && decided
          ? {
              label: `Cases received and decided in fiscal year ${fy}`,
              rows: [
                { key: "received", label: `Received in FY${fy}`, value: received, text: formatInt(received), tone: "yellow" as const },
                { key: "decided", label: `Decided in FY${fy}`, value: decided, text: formatInt(decided), tone: "green" as const },
              ],
            }
          : undefined,
      when: `On ${courtsDay}, from EOIR's case file`,
    };
  }

  // ICE's newest list, the practical training list first, as the OPT page reads it.
  const newest = i.sevp[0]?.year ?? null;
  const list = i.sevp.find((l) => l.year === newest && l.list === "opt") ?? i.sevp.find((l) => l.year === newest) ?? null;
  const leader = list?.rows[0];
  if (list && leader) {
    const kind = list.list === "opt" ? "OPT" : "CPT";
    out["Students and OPT"] = {
      answer: `${leader.employer} had the most F-1 students on ${kind} in ${list.year}`,
      bars: {
        label: `Employers with the most F-1 students on ${kind} in ${list.year}`,
        rows: list.rows.slice(0, 3).map((row) => ({ key: `${row.rank}`, label: row.employer, value: row.total, text: formatInt(row.total), tone: "blue" as const })),
      },
      when: `ICE's list for ${list.year}`,
    };
  }

  return out;
}

/** The previews' readings, each from the reader its page uses; the bulletin's months come from the hub's own read. */
export async function loadTourReadings(months: readonly BulletinMonth[]): Promise<Partial<Record<DataGroup, TourReading>>> {
  const [heads, pwdLine, times, permLine, recruitment, disclosure, courts, sevp, employers, freshness] = await Promise.all([
    getOfficialHeadlines(["pwd", "perm", "h1b", "i140", "i485", "consular"]).catch(
      softFail<Partial<Record<StepGroup, OfficialHeadline>>>("today/tour.headlines", {}),
    ),
    getPwdLine().catch(softFail("today/tour.pwdLine", null)),
    getProcessingTimes().catch(softFail("today/tour.processingTimes", null)),
    getPermLine().catch(softFail("today/tour.permLine", null)),
    getRecruitmentSummary().catch(softFail("today/tour.recruitment", null)),
    doc<TourInputs["disclosure"]>("disclosure_stats").catch(softFail("today/tour.disclosure", null)),
    getEoirCourts().catch(softFail("today/tour.courts", null)),
    getSevpLists().catch(softFail<SevpList[]>("today/tour.sevp", [])),
    // The index's own reads: the head of the sponsors by rank (an indexed read) and the per-request freshness rows.
    getEntitySeed("employer", 3).catch(softFail("today/tour.employers", null)),
    getFreshness().catch(softFail<Awaited<ReturnType<typeof getFreshness>>>("today/tour.freshness", {})),
  ]);
  return tourReadings({
    heads,
    months,
    pwdLine,
    dol: dolNow(times, permLine),
    recruitment,
    disclosure,
    courts,
    sevp,
    employers,
    filesThrough: freshness["perm-cases"]?.asOf ?? null,
  });
}
