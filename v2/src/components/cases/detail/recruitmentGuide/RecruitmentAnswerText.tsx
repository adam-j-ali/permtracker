import { KeepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";
import type { RecruitmentAnswer } from "@/lib/recruitment/answer";

import { RuleHint } from "../RuleHint";

/** The answer about recruitment, the days the PERM can be filed first and what it rests on under it. */
export function RecruitmentAnswerText({ answer, className }: { answer: RecruitmentAnswer; className?: string }) {
  const wrong = answer.kind === "trouble" || answer.kind === "passed";
  return (
    <div className={className}>
      <p className={cn("text-lg font-semibold leading-snug", wrong && "text-data-bad-ink")}>
        <KeepWhole>{answer.line}</KeepWhole>{" "}
        {answer.rule ? <RuleHint label="How these days are counted">{answer.rule}</RuleHint> : null}
      </p>
      {answer.notes.map((note) => (
        <p key={note} className="mt-1 text-base">
          {" "}
          <KeepWhole>{note}</KeepWhole>
        </p>
      ))}
    </div>
  );
}
