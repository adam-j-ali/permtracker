import { HowSoon } from "@/components/community/HowSoon";
import { getReportedSummary } from "@/lib/db/reportedSummary";
import { softFail } from "@/lib/softRead";

/** What each step brings, in the words the sentence uses. */
const THINGS: Readonly<Record<string, string>> = {
  "i485-ap": "advance parole, the travel document, on a pending I-485",
  "i485-ead": "a work permit on a pending I-485",
  "i485-gc": "their green card approved",
};

/** An article's "did anyone get it within 2 months?", for the steps it names, from the hourly build. */
export async function HowSoonNow({ steps }: { steps: string }) {
  const summary = await getReportedSummary().catch(softFail("HowSoonNow", null));
  const shown = steps.split(",").flatMap((id) => {
    const step = summary?.steps.find((s) => s.id === id.trim());
    const thing = THINGS[id.trim()];
    return step && thing ? [{ step, thing }] : [];
  });
  if (shown.length === 0) return null;
  return (
    <div className="not-prose my-6 space-y-8">
      {shown.map((s) => (
        <HowSoon key={s.step.id} step={s.step} thing={s.thing} />
      ))}
    </div>
  );
}
