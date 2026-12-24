import { CaretDownIcon } from "@phosphor-icons/react/ssr";

import { keepWhole } from "@/components/ui/keep-whole";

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

/** An empty conversation: questions to tap for this account's side, and what the assistant can and can't read. */
export function ChatStart({ side, onAsk }: { side: Side; onAsk?: (question: string) => void }) {
  return (
    <div className="flex flex-1 flex-col justify-center gap-5 text-base">
      <div>
        <p className="font-heading text-lg font-bold">What do you want to know?</p>{" "}
        {onAsk ? (
          <ul className="mt-3 flex flex-col gap-2">
            {QUESTIONS[side ?? "waiting"].map((q) => (
              <li key={q}>
                <button
                  type="button"
                  onClick={() => onAsk(q)}
                  className="min-h-11 w-full border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          What it can read{" "}
          <CaretDownIcon aria-hidden="true" className="size-5 shrink-0 text-muted-foreground group-open/reads:rotate-180 transition-transform duration-200 motion-reduce:transition-none" />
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
