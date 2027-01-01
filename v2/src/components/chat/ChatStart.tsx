import { CaretDownIcon } from "@phosphor-icons/react/ssr";

import { BoldPicture } from "@/components/ui/bold-picture";

import { keepWhole } from "@/components/ui/keep-whole";
import { usePageContext } from "@/lib/ai/page-context";
import { cn } from "@/lib/utils";

type Side = "waiting" | "managing" | null;

const QUESTIONS: Record<"waiting" | "managing", readonly string[]> = {
  waiting: ["What's my next step?", "When will my case likely be decided?", "Is my priority date current?", "What does my case status mean?"],
  managing: [
    "Which deadlines come next?",
    "Which cases need something from me?",
    "What does recruitment for a professional job need?",
    "Which month is DOL deciding now?",
  ],
};

/** On a case's own page the first questions are about that case. */
const CASE_QUESTIONS = ["What's next for this case?", "Which deadlines does this case have?"];

/**
 * What the assistant's tools reach, in the words of the Privacy Policy's section 6. The second list is what the server
 * takes out before the assistant reads a case (convex/chatCaseData.ts: withoutPersonalOnlyDetails, withoutCourtDetails
 * and filesInWords), so a change there changes a line here.
 */
const READS = [
  "Your saved cases: names, dates, statuses, case numbers, wages and notes",
  "The names of files you've added to a case",
  "DOL's and USCIS's public records on this site, the visa bulletin and our guides",
  "The web, when the site has no answer",
] as const;
const NEVER = [
  "What's inside your files",
  "That a case is TPS, DACA, asylum, citizenship or another personal kind, and that kind's own dates",
  "Your citizenship, your passport and visa days, or your immigration court details",
] as const;

/**
 * An empty conversation: questions to tap for this account's side, and what the assistant can and can't read. Before the
 * person has agreed to the chat's terms a tap only picks the question (`picked`); it's asked once they agree.
 */
export function ChatStart({ side, onAsk, picked }: { side: Side; onAsk?: (question: string) => void; /** Set before the terms are agreed to: the question waiting, or null. */ picked?: string | null }) {
  const onCase = usePageContext().pageType === "case_detail";
  const usual = QUESTIONS[side ?? "waiting"];
  const questions = onCase ? [...CASE_QUESTIONS, ...usual.slice(-2)] : usual;
  return (
    <div className="flex flex-1 flex-col justify-center gap-5 text-base">
      <div>
        <div className="flex items-center gap-4">
          <BoldPicture name="find" framed eager className="w-20 shrink-0" />{" "}
          <p className="font-heading text-xl font-bold leading-tight">What do you want to know?</p>
        </div>{" "}
        {onAsk ? (
          <ul className="mt-3 flex flex-col gap-2">
            {questions.map((q) => (
              <li key={q}>
                <button
                  type="button"
                  onClick={() => onAsk(q)}
                  {...(picked === undefined ? {} : { "aria-pressed": picked === q })}
                  className={cn(
                    "min-h-11 w-full border-2 border-border px-3 py-2 text-left font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    picked === q ? "bg-primary text-black" : "bg-card hover:bg-muted",
                  )}
                >
                  {q}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>{" "}
      <details className="group/reads">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          What the assistant can read{" "}
          <CaretDownIcon aria-hidden="true" className="size-5 shrink-0 text-muted-foreground fold-caret" />
        </summary>{" "}
        <div className="text-sm">
          <ul className="list-disc space-y-1 pl-5">
            {READS.map((r) => (
              <li key={r}>{keepWhole(r)}</li>
            ))}
          </ul>{" "}
          <p className="mt-3 font-semibold">It never gets</p>{" "}
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {NEVER.map((r) => (
              <li key={r}>{keepWhole(r)}</li>
            ))}
          </ul>
        </div>
      </details>
    </div>
  );
}
