import type { FigureTrend } from "@/components/data/FigureRow";
import { paceTrend } from "@/components/timeline/StepBeside";
import type { SummaryStep } from "@/components/timeline/TimelineSummary";
import type { RoadLeg } from "@/components/timeline/useRoadLegs";
import { dayCount } from "@/lib/myCase/roadGlance";
import type { StepComparison } from "@/lib/stepPeers";
import { postedPace, type PostedComparison } from "@/lib/stepPosted";

/** How a finished step's days compared, in two or three words: with other people's, else with USCIS's posted time. */
export function donePace(beside: StepComparison | null, posted: PostedComparison | null): SummaryStep["pace"] {
  const you = beside?.you;
  // The employer picks the day a PERM is filed, so recruitment is neither quick nor slow.
  if (beside?.bar) return null;
  if (you) {
    if (you.pace === "usual") return { text: "Like most", tone: "level" };
    const quick = you.pace === "quick";
    return { text: beside.unit === "day" ? `${dayCount(Math.abs(you.gap))} ${quick ? "faster" : "slower"}` : quick ? "Faster" : "Slower", tone: quick ? "good" : "bad" };
  }
  if (!posted?.posted) return null;
  return { within: { text: "Usual time", tone: "level" as const }, some: null, past: { text: "Past usual time", tone: "bad" as const } }[postedPace(posted.days, posted.posted)];
}

const DIR = { good: "down", bad: "up", level: "level" } as const;

/** A step's pace as one coloured chip: a finished one's words, or how the wait so far sits in the usual range. */
export function stepTrend({ step, beside, posted }: Pick<RoadLeg, "step" | "beside" | "posted">): FigureTrend | null {
  if (step.state === "now" && beside) return paceTrend(beside.c, beside.month);
  const pace = step.state === "ahead" ? null : donePace(beside?.c ?? null, posted);
  return pace ? { text: beside?.c.unit === "day" && beside.c.you && pace.tone !== "level" ? `${pace.text} than typical` : pace.text, dir: DIR[pace.tone], tone: pace.tone === "level" ? "info" : pace.tone } : null;
}
