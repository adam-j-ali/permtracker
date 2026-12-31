import "server-only";

import { formatDay, formatMonth } from "@/lib/dolFormat";
import { leadLine } from "@/lib/uscisMonthly";
import { caughtUpNow } from "@/lib/consular/scheduling";
import { softFail } from "@/lib/softRead";
import type { StepGroup } from "@/lib/reportedSummary";
import type { SourceKind } from "@/lib/sourceKind";
import { getConsularIndex } from "./consularPosts";
import { getLcaSummary } from "./lcaCases";
import { getPermLine } from "./permLine";
import { getPermWaitTrend, getPwdLine, getPwdNowDocs } from "./pwdDayQueue";
import type { WaitTrend } from "@/lib/pwdNow";
import type { TrendSeries } from "@/lib/figureTrend";
import { getPwdSummary, permPending } from "./pwdCases";
import { getRecordCounts } from "./recordCounts";
import { monthsPhrase } from "@/lib/uscisQuarterlyShape";
import { getUscisFormMedian, getUscisFormMedianSeries } from "./uscisQuarterly";
import { getUscisMonthly } from "./uscisMonthly";
import { formatInt } from "@/lib/format";

/**
 * Each step's one headline figure from the agency itself (DOL, USCIS, State), dated and linked, for the shared
 * "both sources" section (src/components/community/StepBothSources.tsx) that sits beside people's reported cases on
 * every page about a step. Each comes from the reader the step's own page already uses, so the two never differ.
 *
 * A failed read loses only that figure (null), never a page; a figure with no date is never shown.
 */
export interface OfficialHeadline {
  /** The figure itself, as printed: "17,098", "6.1 months". */
  value: string;
  label: string;
  /** What it is and when it was true, as a reader's sentence. */
  note: string;
  /** When it was true, in a few words: shown under the figure, with the sentence above in its fold. */
  when: string;
  href: string;
  /** Our own check of DOL's case-status service is measured; a figure the agency prints is official. */
  kind: SourceKind;
  /**
   * A figure that's itself a wait, in days, and the reported steps that measure the same span: drawn as a dashed mark
   * on those steps' bars, so the agency's figure and people's median sit on one scale. Only where the two measure the
   * same thing: a count of cases waiting has no place on a scale of days.
   */
  span?: { days: number; steps: readonly string[]; name: string; value: string };
  /**
   * The figure's recent history, oldest first, and which way is good for a person waiting: fewer days or cases is
   * good. Drawn as a small line beside the figure, coloured by meaning. It's always the history of `value` itself.
   */
  trend?: TrendSeries;
  /** Where the step's question is "how long" and the figure is a count, the wait itself with its own history. */
  wait?: { value: string; label: string; trend?: TrendSeries };
}

/** A wait trend's medians, in days, oldest first: the newest thirteen months, so the first is a year before the last. */
function waitPoints(trend: WaitTrend | null): WaitTrend["months"] {
  return (trend?.months ?? []).filter((m) => Number.isFinite(m.p50) && m.p50 > 0).slice(-13);
}

/** Three points or more as a trend, each with the words it's read out in; fewer draw nothing. */
function trendOf(per: TrendSeries["per"], points: readonly { n: number; when: string; said: string }[]): { trend?: TrendSeries } {
  return points.length >= 3
    ? { trend: { points: points.map((p) => p.n), goodWhen: "down", per, tips: points.map((p) => `${p.when}\n${p.said}`) } }
    : {};
}

const waitTrend = (months: WaitTrend["months"]) =>
  trendOf("month", months.map((m) => ({ n: m.p50, when: `Decided in ${formatMonth(m.m) ?? m.m}`, said: `Half waited ${formatInt(m.p50)} days or less` })));

/** A month is 30.4375 days on average: how a median in months goes on a scale of days. */
const DAYS_A_MONTH = 30.4375;

async function pwd(): Promise<OfficialHeadline | null> {
  const [summary, line, docs] = await Promise.all([
    getPwdSummary().catch(softFail("officialHeadlines.pwdSummary", null)),
    getPwdLine().catch(softFail("officialHeadlines.pwdLine", null)),
    getPwdNowDocs().catch(softFail("officialHeadlines.pwdNowDocs", null)),
  ]);
  const points = waitPoints(docs?.trend ?? null);
  // PERM's own wage requests: the same count /pwd-cases and the homepage show (the H-1B, H-1B1 and E-3 ones wait apart).
  const waiting = permPending(summary);
  if (!line && !waiting) return null;
  // Each figure names its own day: the count its summary's, the month DOL is on the line's.
  const checked = formatDay((waiting ? summary?.asOf : line?.asOf) ?? null);
  const lineChecked = formatDay(line?.asOf ?? null);
  if (!checked) return null;
  return {
    value: waiting ? formatInt(waiting) : `${formatInt(line!.waitDays)} days`,
    label: waiting ? "PERM wage requests waiting at DOL" : "DOL's wage request wait",
    note: line
      ? `DOL is issuing determinations on requests filed ${formatDay(line.day)}, about ${formatInt(line.waitDays)} days after filing, by our check of ${lineChecked}.`
      : `By our check of DOL's case-status service on ${checked}.`,
    when: `Checked ${checked}`,
    href: "/pwd-cases",
    kind: "measured",
    ...(line ? { span: { days: line.waitDays, steps: ["pwd"], name: "DOL's wait now, by our count", value: `${formatInt(line.waitDays)} days` } } : {}),
    // The history is of the wait, so it rides with the wait, never under the count of requests waiting.
    ...(line
      ? {
          wait: {
            value: `${formatInt(line.waitDays)} days`,
            label: "DOL's wait now",
            ...waitTrend(points),
          },
        }
      : {}),
  };
}

async function perm(): Promise<OfficialHeadline | null> {
  const [counts, line, waits] = await Promise.all([
    getRecordCounts().catch(softFail("officialHeadlines.recordCounts", null)),
    getPermLine().catch(softFail("officialHeadlines.permLine", null)),
    getPermWaitTrend().catch(softFail("officialHeadlines.permWaitTrend", null)),
  ]);
  const points = waitPoints(waits);
  const newest = waits?.months.at(-1);
  const pending = counts?.find((f) => f.label === "PERM cases pending at DOL");
  if (!pending) return null;
  const checked = formatDay(pending.asOf);
  if (!checked) return null;
  return {
    value: formatInt(pending.value),
    label: "PERM cases pending at DOL",
    note: line
      ? `DOL is deciding cases filed in ${formatMonth(line.month)}, by our check of DOL's case status on ${checked}.`
      : `By our check of DOL's case status on ${checked}.`,
    when: `Checked ${checked}`,
    href: "/perm-queue",
    kind: "measured",
    ...(newest && newest.p50 > 0 && formatMonth(newest.m)
      ? {
          wait: {
            value: `${(newest.p50 / DAYS_A_MONTH).toFixed(1)} months`,
            label: `Half the cases DOL decided in ${formatMonth(newest.m)} waited this long or less`,
            ...waitTrend(points),
          },
        }
      : {}),
  };
}

/** The reported steps each USCIS median measures: filing to decision, premium or not, since USCIS's median counts both. */
const MEDIAN_STEPS: Record<"I-140" | "I-129", readonly string[]> = {
  "I-140": ["i140-premium", "i140-regular", "i140-premium-niw", "i140-regular-niw"],
  "I-129": ["h1b-premium", "h1b-regular"],
};

async function uscisMedian(form: "I-140" | "I-129", href: string): Promise<OfficialHeadline | null> {
  const [m, series] = await Promise.all([
    getUscisFormMedian(form).catch(softFail(`officialHeadlines.median.${form}`, null)),
    getUscisFormMedianSeries(form, 9).catch(softFail(`officialHeadlines.medianSeries.${form}`, [])),
  ]);
  if (!m || m.medianMonths === null) return null;
  const through = formatDay(m.quarterEnd);
  if (!through) return null;
  return {
    value: `${m.medianMonths} months`,
    label: `USCIS's typical time for the ${form}`,
    note: `Half of the ${form}s USCIS decided in the quarter that ended ${through} took less time than this.`,
    when: `Quarter ended ${through}`,
    href,
    kind: "official",
    span: { days: Math.round(m.medianMonths * DAYS_A_MONTH), steps: MEDIAN_STEPS[form], name: "USCIS's typical time, premium and regular together", value: `${m.medianMonths} months` },
    ...trendOf("quarter", series.map((q) => ({ n: q.months, when: `Quarter ${q.quarter} of fiscal ${q.fy}`, said: monthsPhrase(q.months) }))),
  };
}

/** USCIS prints the I-130 in two rows, a citizen's closest family and everyone else, months apart: both are said. */
async function i130(): Promise<OfficialHeadline | null> {
  const [closest, others] = await Promise.all(
    ["(Immediate Relative)", "(All Other Relative)"].map((title) => getUscisFormMedian("I-130", title).catch(softFail(`officialHeadlines.median.I-130 ${title}`, null))),
  );
  const through = closest ? formatDay(closest.quarterEnd) : null;
  if (!closest || !through) return null;
  const other = others?.quarterEnd === closest.quarterEnd ? monthsPhrase(others.medianMonths) : null;
  return {
    value: monthsPhrase(closest.medianMonths),
    label: "USCIS's typical time for a citizen's spouse, parent or unmarried child under 21",
    note: `Half of the I-130s USCIS decided for them in the quarter that ended ${through} took less time than this.${other ? ` For every other relative, half took less than ${other}.` : ""}`,
    when: `Quarter ended ${through}${other ? `. Other relatives: ${other}` : ""}`,
    href: "/uscis-processing-times/i-130",
    kind: "official",
  };
}

async function i485(): Promise<OfficialHeadline | null> {
  const doc = await getUscisMonthly().catch(softFail("officialHeadlines.uscisMonthly", null));
  const line = leadLine(doc, "I-485");
  const counted = line?.points.filter((p) => p.pending !== null) ?? [];
  const newest = counted.at(-1);
  const pendingSeries = counted.slice(-13).map((p) => ({ n: Number(p.pending), when: `End of ${formatMonth(p.month) ?? p.month}`, said: `${formatInt(Number(p.pending))} pending` }));
  if (!newest || newest.pending === null) return null;
  const month = formatMonth(newest.month);
  if (!month) return null;
  return {
    value: formatInt(newest.pending),
    label: "Employment-based I-485s pending at USCIS",
    note: `At the end of ${month}, from USCIS's monthly report to Congress.`,
    when: `End of ${month}`,
    href: "/uscis-processing-times/i-485",
    kind: "official",
    ...trendOf("month", pendingSeries),
  };
}

async function consular(): Promise<OfficialHeadline | null> {
  const index = await getConsularIndex().catch(softFail("officialHeadlines.consularIndex", null));
  const now = index ? caughtUpNow(index) : null;
  if (!now) return null;
  const when = formatDay(now.asOf);
  if (!when) return null;
  return {
    value: `${formatInt(now.caughtUp)} of ${formatInt(now.listed)}`,
    label: "Consulates scheduling employment cases on time",
    note: `From State's immigrant visa scheduling tool, updated ${when}.`,
    when: `Updated ${when}`,
    href: "/consular-posts",
    kind: "official",
  };
}

async function h1b(): Promise<OfficialHeadline | null> {
  const [median, lca] = await Promise.all([
    uscisMedian("I-129", "/uscis-processing-times/i-129"),
    getLcaSummary().catch(softFail("officialHeadlines.lcaSummary", null)),
  ]);
  if (median) return median;
  const checked = formatDay(lca?.asOf ?? null);
  if (!lca || !lca.pending || !checked) return null;
  return {
    value: formatInt(lca.pending),
    label: "LCAs waiting at DOL",
    note: `By our check of DOL's case-status service on ${checked}.`,
    when: `Checked ${checked}`,
    href: "/lca-cases",
    kind: "measured",
  };
}

const READERS: Record<StepGroup, () => Promise<OfficialHeadline | null>> = {
  i130,
  h1b,
  pwd,
  perm,
  i140: () => uscisMedian("I-140", "/uscis-processing-times/i-140"),
  i485,
  consular,
};

/** The agency's headline figure for each step asked for, read in parallel; a step whose figure couldn't be read is left out. */
export async function getOfficialHeadlines(groups: readonly StepGroup[]): Promise<Partial<Record<StepGroup, OfficialHeadline>>> {
  const got = await Promise.all(groups.map(async (g) => [g, await READERS[g]()] as const));
  return Object.fromEntries(got.filter(([, h]) => h !== null)) as Partial<Record<StepGroup, OfficialHeadline>>;
}
