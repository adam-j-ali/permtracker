/**
 * What a person's own case page says about recruitment: the day their PERM can be filed and the last day it can, or
 * which day is still missing. Every date comes from the one reading of the rules (convex/lib/perm/recruitment/standing.ts);
 * these are only the words. The employer and its law firm do these steps, so nothing here tells the person to do one.
 */
import { shortDate } from "@convex/lib/months";
import { eta9089Filed, type FiledInput } from "@convex/lib/perm/filed";
import { FILING_WINDOW_RULE, FILING_WINDOW_RULE_LIMITED } from "@/lib/cases/dateRules";
import { andList } from "@/lib/describe";
import { inDays } from "@/lib/greenCard/doNow";
import { ADDITIONAL_STEPS_REQUIRED, recruitmentDaysOf, recruitmentStanding, secondAdInJournal, type RecruitmentDays, type RecruitmentPart } from "@/lib/perm";

export interface RecruitmentAnswer {
  /**
   * "filed": over, nothing left to say. "missing": a day is still to add. "trouble": the days leave none to file on.
   * "passed": the last day to file has gone by. "ahead" and "open": the filing days, before and after the first of them.
   */
  kind: "filed" | "missing" | "trouble" | "passed" | "ahead" | "open";
  line: string;
  /** What the answer leaves out or rests on, one sentence each. */
  notes: readonly string[];
  /** How the filing days are counted, once there are any. */
  rule?: string;
}

const day = (iso: string) => shortDate(iso) ?? iso;

const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** What a step still needs, in the words of a list: "the job order", "the second Sunday ad", "2 extra steps". */
export function stillNeeded(part: RecruitmentPart, days: RecruitmentDays): string[] {
  const needs = (field: string) => (part.missing as readonly string[]).includes(field);
  switch (part.key) {
    case "jobOrder":
      return needs("jobOrderStartDate") ? ["the job order"] : needs("jobOrderEndDate") ? ["the job order's last day"] : [];
    case "sundayAds":
      return [
        ...(needs("sundayAdFirstDate") ? ["the first Sunday ad"] : []),
        ...(needs("sundayAdSecondDate") ? [secondAdInJournal(days) ? "the journal ad" : "the second Sunday ad"] : []),
      ];
    case "notice":
      return needs("noticeOfFilingStartDate") ? ["the notice of filing"] : needs("noticeOfFilingEndDate") ? ["the notice of filing's last day"] : [];
    case "extraSteps":
      return part.stepsToAdd > 0 ? [count(part.stepsToAdd, "extra step")] : [];
  }
}

const NO_DEGREE = "If the job needs a bachelor's degree, add its extra steps too: they can move these days.";
const WAGE_ENDS_FIRST = "Your wage determination ends on that last day, sooner than the first step alone would close it.";
const NO_WAGE_DAY = "Add the day your wage request was decided too. It can make the last day to file earlier.";

export function recruitmentAnswer(caseData: Readonly<Record<string, unknown>>, today: string): RecruitmentAnswer {
  const days = recruitmentDaysOf(caseData);
  const standing = recruitmentStanding(days, today);
  if (eta9089Filed(caseData as FiledInput)) {
    const filed = typeof caseData.eta9089FilingDate === "string" && caseData.eta9089FilingDate ? caseData.eta9089FilingDate : null;
    return { kind: "filed", line: filed ? `Your PERM was filed ${day(filed)}.` : "Your PERM is filed.", notes: [] };
  }

  const { opens, closes, closesByWage, begun, beginBy } = standing;
  const rule = closesByWage ? FILING_WINDOW_RULE_LIMITED : FILING_WINDOW_RULE;
  const wage = begun && !days.pwdDeterminationDate ? [NO_WAGE_DAY] : [];
  if (!begun) {
    const begin = !beginBy
      ? []
      : beginBy < today
        ? [`Your wage determination ended ${day(beginBy)}. If the first step began by then, add its day. If none did, your employer needs a new one.`]
        : [`The first step has to begin by ${day(beginBy)}, when your wage determination ends.`];
    return { kind: "missing", line: "Add your employer's ads and postings to see the day your PERM can be filed.", notes: begin };
  }
  if (!opens || !closes) {
    return {
      kind: "missing",
      line: `Add ${andList(standing.parts.flatMap((p) => stillNeeded(p, days)))} to see the day your PERM can be filed.`,
      notes: [...(closes ? [`With the days added so far, ${day(closes)} is the last day it can be filed.`] : []), ...wage],
    };
  }
  const notes = [...(closesByWage ? [WAGE_ENDS_FIRST] : []), ...(days.isProfessionalOccupation ? [] : [NO_DEGREE]), ...wage];
  if (standing.noDayToFile) {
    return { kind: "trouble", line: `These days leave no day to file. The first day would be ${day(opens)}, and the last is ${day(closes)}.`, notes: ["Check each day with your law firm.", ...notes], rule };
  }
  if (closes < today) {
    return { kind: "passed", line: `The last day to file was ${day(closes)}.`, notes: ["If your PERM went in by then, add the day it was filed. If it didn't, your employer has to recruit again.", ...notes], rule };
  }
  return opens <= today
    ? { kind: "open", line: closes === today ? "Today is the last day your PERM can be filed." : `Your PERM can be filed now, and by ${day(closes)}, ${inDays(closes, today)}.`, notes, rule }
    : { kind: "ahead", line: `Your PERM can be filed from ${day(opens)}, ${inDays(opens, today)}, and by ${day(closes)}.`, notes, rule };
}

/** A step's days beside its name: "Sep 1 to Oct 2, 2026", "Sep 6, 2026, one more to add". */
export function partDays(part: RecruitmentPart, days: RecruitmentDays): string | null {
  if (part.state === "empty") return null;
  if (part.key === "extraSteps") return part.stepsToAdd > 0 ? `${ADDITIONAL_STEPS_REQUIRED - part.stepsToAdd} of ${ADDITIONAL_STEPS_REQUIRED} added` : span(part.from, part.to);
  if (part.key === "sundayAds" && part.missing.length === 0) return `${day(part.from!)} and ${day(part.to!)}`;
  const needs = stillNeeded(part, days);
  return needs.length > 0 ? `${day((part.from ?? part.to)!)}. Add ${andList(needs)}.` : span(part.from, part.to);
}

function span(from: string | undefined, to: string | undefined): string {
  if (!from || !to || from === to) return day((from ?? to)!);
  return `${day(from)} to ${day(to)}`;
}
