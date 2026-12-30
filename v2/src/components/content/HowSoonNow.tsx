import { HowSoon } from "@/components/community/HowSoon";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { getReportedSummary, getStepChoices, howSoonHeld } from "@/lib/db/reportedSummary";
import { howSoonFigure } from "@/lib/reportedSummary";
import { softFail } from "@/lib/softRead";
import { easternDay } from "@convex/lib/time";

/** An article's "did anyone get it within 2 months?", opened on the step it names, from the hourly build. */
export async function HowSoonNow({ step: id }: { step: string }) {
  const [summary, choices] = await Promise.all([
    getReportedSummary().catch(softFail("HowSoonNow", null)),
    getStepChoices().catch(softFail("HowSoonNow/choices", null)),
  ]);
  const step = summary?.steps.find((s) => s.id === id);
  if (!step?.within) return null;
  const held = await howSoonHeld(step.id, choices?.steps);
  return (
    <div className="not-prose my-6">
      {/* The picker reads the address even where it never writes it: without this a prerendered article fails its build. */}
      <SearchParamsBoundary>
        <HowSoon step={step} figure={howSoonFigure(step)} choices={choices?.steps ?? null} today={choices?.today ?? easternDay()} keepInAddress={false} held={held} />
      </SearchParamsBoundary>
    </div>
  );
}
