import { CaseAlertForm } from "@/components/tools/CaseAlertForm";
import { CasePushAlert } from "@/components/tools/CasePushAlert";
import { OwnCaseSwap } from "@/components/tools/OwnCaseSwap";
import { CaseTelegramAlert } from "@/components/tools/TelegramAlert";
import { programNoun, type FlagProgram } from "@/lib/flagCaseNumber";
import { cn } from "@/lib/utils";

/**
 * The two ways to hear when a case number moves: an email, and folded under
 * it a browser notification. Offered for every program the alert sweeps watch
 * (convex/caseAlerts.ts reads all four tables), on a pending case and on a
 * number we hold no record for yet: a recent filing DOL hasn't indexed is the
 * case most worth watching. Both forms work out the program from the number;
 * `program` only changes the wording.
 *
 * A number already on one of the signed-in reader's cases gets a link to that case in place of the email form
 * (OwnCaseSwap): its case emails it. The browser and Telegram choices stay.
 *
 * `inline` sits inside a result's answer panel; `card` stands on its own.
 */
export function WatchThisNumber({
  caseNumber,
  program,
  variant = "card",
  afterIssue = false,
  expires = null,
  className,
}: {
  caseNumber: string;
  program: FlagProgram;
  variant?: "inline" | "card";
  /** DOL has finished with this filing (src/lib/stepAfter.ts): each channel watches for the next one that may follow it. */
  afterIssue?: boolean;
  /** The wage determination's last day, when known. */
  expires?: string | null;
  className?: string;
}) {
  return (
    <div className={cn(variant === "card" && "object p-5 sm:p-6", className)}>
      <OwnCaseSwap number={caseNumber} noun={programNoun(program)} line>
        <CaseAlertForm caseNumber={caseNumber} program={program} afterIssue={afterIssue} expires={expires} />
      </OwnCaseSwap>{" "}
      <CasePushAlert caseNumber={caseNumber} afterIssue={afterIssue} expires={expires} />{" "}
      <CaseTelegramAlert caseNumber={caseNumber} afterIssue={afterIssue} expires={expires} />
    </div>
  );
}
