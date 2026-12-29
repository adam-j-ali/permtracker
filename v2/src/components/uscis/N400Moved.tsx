import { LineChart } from "@/components/numbers/LineChart";
import { KeepWhole } from "@/components/ui/keep-whole";
import type { PastAnswer } from "@/lib/n400Line";
import { MOVED_METHOD, movedWords } from "@/lib/n400Words";
import { monthFromIndex, monthIndex, monthYear } from "@convex/lib/months";

const monthOf = (day: string) => monthYear(day.slice(0, 7)) ?? day;
const answerAt = (index: number) => monthOf(monthFromIndex(Math.round(index)));

/** The answer for the reader's filing day as it stood at each past quarter's end, then now. Nothing under two answers. */
export function N400Moved({ answers, place }: { answers: readonly PastAnswer[]; place: string }) {
  if (answers.length < 2) return null;
  const words = movedWords(answers);
  return (
    <div className="mt-8 max-w-3xl">
      <h3 className="font-heading text-xl font-bold">
        <KeepWhole>{"How your N-400 answer has moved"}</KeepWhole>
      </h3>{" "}
      {words ? <p className="mt-2 text-lg leading-relaxed">{words}</p> : null}{" "}
      <LineChart
        className="mt-4"
        points={answers.map((a) => ({ date: a.on, value: monthIndex(a.half) }))}
        label={`The month half of the people from your filing day in ${place} are decided by, as the counts said it at each quarter's end`}
        noun=""
        valueName="It said"
        nowLabel="Now"
        format={answerAt}
        dateLabel={monthOf}
        axisDateLabel={(d) => monthOf(d).replace(" ", "\n")}
      />{" "}
      <p className="mt-3 text-base leading-relaxed text-muted-foreground">
        <KeepWhole>{MOVED_METHOD}</KeepWhole>
      </p>
    </div>
  );
}
