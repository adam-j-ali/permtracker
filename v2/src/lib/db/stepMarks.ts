import "server-only";

import type { AgencyMark } from "@/components/community/StepFigures";
import { formatDay, formatMonth } from "@/lib/dolFormat";
import { DAYS_A_MONTH } from "@/lib/programGlance";
import type { StepGroup } from "@/lib/reportedSummary";
import { softFail } from "@/lib/softRead";
import { sampleMarks } from "@/lib/uscisSteps";
import { getOfficialHeadlines, type OfficialHeadline } from "./officialHeadlines";
import { getPermWaitTrend } from "./pwdDayQueue";
import { getUscisFormMedian } from "./uscisQuarterly";
import { getSampleSteps } from "./uscisSample";

/**
 * Everything else that measures the same wait as a reported step, to draw on that step's own bar: the agency's figure
 * (USCIS's quarterly medians) and what we observe (our count of DOL's decisions, the USCIS receipt sample). A mark
 * goes only on a step that measures the same span, and a read that fails loses its mark, never the bar.
 */

/** The steps that follow an I-485, each with the one line of USCIS's quarterly file that measures the same filing. */
const I485_LINES = [
  { step: "i485-gc", form: "I-485", line: "(Employment)", who: "employment-based I-485s" },
  { step: "i485-ead", form: "I-765", line: "(Adjustment Of Status)", who: "I-765s filed with an I-485" },
  { step: "i485-ap", form: "I-131", line: "Advance Parole Document for Aliens Inside", who: "I-131s for advance parole" },
] as const;

async function uscisMarks(): Promise<AgencyMark[]> {
  const got = await Promise.all(
    I485_LINES.map(async ({ step, form, line, who }): Promise<AgencyMark[]> => {
      const m = await getUscisFormMedian(form, line).catch(softFail(`stepMarks.${form}`, null));
      const through = m ? formatDay(m.quarterEnd) : null;
      if (!m?.medianMonths || !through) return [];
      return [{
        kind: "official",
        steps: [step],
        days: Math.round(m.medianMonths * DAYS_A_MONTH),
        name: "USCIS's typical time",
        value: `${m.medianMonths} months`,
        note: `It covers the ${who} USCIS decided in the quarter that ended ${through}, denials too.`,
      }];
    }),
  );
  return got.flat();
}

async function permMark(): Promise<AgencyMark[]> {
  const newest = (await getPermWaitTrend().catch(softFail("stepMarks.permWait", null)))?.months.at(-1);
  const month = newest ? formatMonth(newest.m) : null;
  if (!newest || !(newest.p50 > 0) || !month) return [];
  return [{
    kind: "measured",
    steps: ["perm"],
    days: newest.p50,
    name: "Our count of DOL's decisions",
    value: `${newest.p50.toLocaleString("en-US")} days`,
    note: `Half of the ${newest.n.toLocaleString("en-US")} cases DOL decided in ${month} took this long or less.`,
  }];
}

/** The marks for the step groups asked for. `official` is the headlines already read, when the caller holds them. */
export async function getStepMarks(
  groups: readonly StepGroup[],
  official?: Partial<Record<StepGroup, OfficialHeadline>>,
): Promise<AgencyMark[]> {
  const has = (g: StepGroup) => groups.includes(g);
  const [heads, uscis, perm, sample] = await Promise.all([
    official ?? getOfficialHeadlines(groups),
    has("i485") ? uscisMarks() : [],
    has("perm") ? permMark() : [],
    has("i485") || has("i140") ? getSampleSteps().catch(softFail("stepMarks.sample", null)) : null,
  ]);
  const spans = groups.flatMap((g): AgencyMark[] => {
    const h = heads[g];
    return h?.span ? [{ ...h.span, kind: h.kind }] : [];
  });
  return [...spans, ...uscis, ...perm, ...sampleMarks(sample)];
}
