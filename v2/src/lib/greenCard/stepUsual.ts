import type { CaseRoadStepId } from "@convex/lib/road/caseRoadView";
import { shortDate } from "@convex/lib/months";
import { i140PremiumCounts } from "@convex/lib/perm/calculators/premiumClock";
import { officialTimeFor, postedGroup, type EstimateCaseDates, type StepFiguresPayload } from "@/lib/caseStepEstimates";
import { formatInt } from "@/lib/format";
import { caseRoadOf, chargeabilityOf, greenCardPathOf, isFamilyBased, type GreenCardFields } from "@/lib/perm";
import { getI140ProcessingTime, PROCESSING_TIMES_AS_OF, type I140Category } from "@/lib/processing-times/i140ProcessingTimes";
import { windowText } from "@/lib/reportedSummary";
import { CARD_MAILED } from "@/lib/stepPeers";

import { daysInMonths, type HomeFact, type UsualTime } from "./home";

/** How long a step usually takes, in a few words, and whose figure that is, dated. */
export interface StepUsual {
  figure: string;
  source: string;
}

/** What the usual lengths read: three of the planner's spans, in days, and the day each DOL one was read. */
export interface UsualFigures {
  figures: { spans: { pwd?: Span; perm?: Span; i485?: Span; consular?: Span }; consularPause?: { sinceLabel: string } | null };
  asOf: { pwd?: string | null; perm?: string | null };
}
type Span = { low: number; high: number } | null | undefined;

type UsualCase = GreenCardFields & Parameters<typeof i140PremiumCounts>[0] & { ebCategory?: string | null; i140Category?: string | null };

const dayWords = (iso: string) => shortDate(iso) ?? iso;

/** The I-140's kind as USCIS posts its time, by the case's category: its subtype code and the category it sits in. */
export const I140_KIND: Record<string, { category: Exclude<I140Category, "">; code?: string }> = {
  "EB-1A": { category: "EB-1", code: "E11" },
  "EB-1B": { category: "EB-1", code: "E12" },
  "EB-1C": { category: "EB-1", code: "E13" },
  "EB-2": { category: "EB-2", code: "E21" },
  "EB-2-NIW": { category: "EB-2-NIW", code: "NIW" },
  "EB-3-professional": { category: "EB-3", code: "E31" },
  "EB-3-skilled": { category: "EB-3", code: "E31" },
  "EB-3-other": { category: "EB-3", code: "EW3" },
};
/** The older, coarser category: its kind is known only for EB-2 and the waiver; EB-1 and EB-3 keep their range. */
export const LEGACY_I140_KIND: Record<string, { category: Exclude<I140Category, "">; code?: string }> = {
  "EB-1": { category: "EB-1" },
  "EB-2": { category: "EB-2", code: "E21" },
  "EB-2-NIW": { category: "EB-2-NIW", code: "NIW" },
  "EB-3": { category: "EB-3" },
};

export const monthsText = (low: number, high: number) => (low === high ? `${high} ${high === 1 ? "month" : "months"}` : `${low} to ${high} months`);

/** The usual for a DOL step: how long the cases DOL decided on its last working day had waited, 8 in 10 of them. */
export function dolUsual(step: "perm" | "pwd", plan: UsualFigures | null | undefined): UsualTime | null {
  const span = plan?.figures.spans[step];
  const asOf = plan?.asOf[step];
  if (!span || !asOf) return null;
  const what = step === "perm" ? "PERM cases DOL decided" : "wage requests DOL determined";
  return { kind: "range", low: span.low, high: span.high, of: `that 8 in 10 of the ${what} on ${dayWords(asOf)} had waited` };
}

/** The facts the visa bulletin's line is read by that the case doesn't hold yet. */
export function lineFactsMissing(f: GreenCardFields): HomeFact[] {
  const category: HomeFact[] = isFamilyBased(f) ? (f.familyCategory ? [] : ["familyCategory"]) : f.ebCategory || f.i140Category ? [] : ["ebCategory"];
  return chargeabilityOf(f) ? category : [...category, "countryOfBirth"];
}

const USCIS_EMPLOYMENT_TIMES = "USCIS's typical employment-based times, the last four quarters";

/**
 * Where a person hasn't said how they'll finish: both ways to the green card, each with what its time rests on. Inside
 * the US that's USCIS's I-485; from abroad, the National Visa Center and then an embassy's interview.
 */
export function bothWays(i485: string, figures: UsualFigures["figures"] | null | undefined): string {
  const span = figures?.spans.consular;
  const abroad = figures?.consularPause
    ? `immigrant visa interviews have been paused at most US embassies since ${figures.consularPause.sinceLabel}, so there's no date until they resume`
    : span
      ? `${monthsText(daysInMonths(span.low), daysInMonths(span.high))} for the National Visa Center's document review and an embassy interview, from the State Department's records`
      : null;
  return abroad ? `In the US, with an I-485: ${i485}. Abroad, with consular processing: ${abroad}.` : i485;
}

/**
 * How long a step still ahead usually takes, for one no date can be given for yet: DOL's newest decisions, USCIS's
 * posted time for the case's own kind (both the green card's kinds a PERM can end in while it has none), and the days
 * people reported their card took in the mail. Nothing for a step nothing dated is known about.
 */
export function stepUsual(id: CaseRoadStepId, f: UsualCase, { plan, stepFigures, main }: { plan?: UsualFigures | null; stepFigures: StepFiguresPayload | null; main: object }): StepUsual | null {
  if (id === "pwd" || id === "perm") {
    const u = dolUsual(id, plan);
    const asOf = plan?.asOf[id];
    if (u?.kind !== "range" || !asOf) return null;
    return { figure: `${formatInt(Math.round(u.low))} to ${formatInt(Math.round(u.high))} days`, source: `For 8 in 10 of the ${id === "perm" ? "PERM cases DOL decided" : "wage requests DOL determined"} on ${dayWords(asOf)}` };
  }
  if (id === "i140" && caseRoadOf(f) === "perm" && !isFamilyBased(f)) {
    if (i140PremiumCounts(f)) return null;
    const known = (f.ebCategory && I140_KIND[f.ebCategory]) || (f.i140Category && LEGACY_I140_KIND[f.i140Category]) || null;
    const categories = known ? [known.category] : (["EB-2", "EB-3"] as const);
    // The kinds a PERM can end in: a Schedule A nurse's petition needs none, and its long wait isn't this road's.
    const kinds = categories.flatMap((c) => getI140ProcessingTime(c)?.subtypes ?? []).filter((k) => k.code !== "NUR" && (!known?.code || k.code === known.code));
    if (kinds.length === 0) return null;
    const months = kinds.map((k) => k.months80);
    return { figure: `within ${monthsText(Math.min(...months), Math.max(...months))}`, source: `For 8 in 10 ${categories.join(" and ")} I-140s (USCIS's posted time, ${dayWords(PROCESSING_TIMES_AS_OF)})` };
  }
  if (id === "i485") {
    const o = stepFigures ? officialTimeFor("i485", stepFigures, main as EstimateCaseDates) : null;
    if (o) return { figure: `within ${monthsText(o.min, o.max)}`, source: `For 8 in 10 ${postedGroup("i485", main as EstimateCaseDates)} (USCIS's posted time, ${dayWords(o.postedOn)})` };
    const span = isFamilyBased(f) ? null : plan?.figures.spans.i485;
    if (!span) return null;
    const [low, high] = [daysInMonths(span.low), daysInMonths(span.high)];
    return { figure: monthsText(low, high), source: greenCardPathOf(f) ? USCIS_EMPLOYMENT_TIMES : bothWays(USCIS_EMPLOYMENT_TIMES, plan?.figures) };
  }
  if (id === "card" && greenCardPathOf(f) !== "consular") {
    const mail = stepFigures?.cardMail;
    if (!mail || mail.median === null) return null;
    return { figure: `about ${mail.median} days`, source: `From ${formatInt(mail.n)} people ${CARD_MAILED} in ${windowText(mail.windowDays)}` };
  }
  return null;
}
