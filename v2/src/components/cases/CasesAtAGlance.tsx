import Link from "next/link";
import { CaretRightIcon } from "@phosphor-icons/react/ssr";

import { StageTag } from "@/components/data/ExpectedSign";
import { KeepWhole } from "@/components/ui/keep-whole";
import type { RoadWindow } from "@/lib/caseRoadView";
import { windowBrief } from "@/lib/greenCard/answer";
import { WHOSE_WORDS, type CaseCard, type CaseCardTone } from "@/lib/myCase/caseCards";
import { caseTimeWords, caseUpdateWords } from "@/lib/myCase/casesPicture";
import { cn } from "@/lib/utils";
import { expectedStage } from "@convex/lib/expectedStage";

const EDGE: Readonly<Record<CaseCardTone, string>> = { good: "bg-chart-green", waiting: "bg-chart-yellow", bad: "bg-chart-red", ended: "bg-chart-purple" };

/** When the form is likely decided, and how near that is: a line of its own across the row, so neither breaks on a phone. */
function LikelyLine({ w, today }: { w: RoadWindow | undefined; today: string }) {
  const stage = expectedStage(w, today);
  return w ? (
    <span className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <span className="text-base font-semibold">{windowBrief(w, today)}</span> {stage ? <StageTag stage={stage} /> : null}
    </span>
  ) : null;
}

/**
 * Every form the person has filed, a short row each, so a phone shows several at once: the form, where it stands and
 * how long it's been, and when it's likely decided where the form is the step its case is at (`likely`, by the card's
 * key). The colour repeats the status beside it, never says it alone. Each row opens its case.
 */
export function CasesAtAGlance({ cards, today, likely }: { cards: readonly CaseCard[]; today: string; likely?: ReadonlyMap<string, RoadWindow> }) {
  if (cards.length < 2) return null;
  return (
    <section aria-label="At a glance">
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 [&>*]:min-w-0">
        {cards.map((c) => (
          <li key={c.key}>
            <Link href={`/cases/${c.caseId}`} className="group/row flex h-full min-h-16 border-2 border-foreground bg-card shadow-hard-sm transition-colors hover:bg-tint focus-visible:outline-2">
              <span aria-hidden="true" className={cn("w-3 shrink-0 border-r-2 border-foreground", EDGE[c.tone])} />
              <span className="min-w-0 flex-1 px-3 py-2">
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block font-heading text-xl font-bold leading-tight">
                      <KeepWhole>{`${WHOSE_WORDS[c.whose]}${c.form}`}</KeepWhole>
                    </span>{" "}
                    <span className="block text-sm text-muted-foreground sm:text-base">{c.name}</span>
                  </span>{" "}
                  <span className="max-w-[55%] text-right">
                    <span className="block text-base font-semibold leading-snug">
                      <KeepWhole>{c.status}</KeepWhole>
                    </span>{" "}
                    <span className="block text-sm text-muted-foreground sm:text-base">{caseTimeWords(c, { dates: false })}</span>{" "}
                    {c.update ? <span className="block text-sm text-muted-foreground sm:text-base">{caseUpdateWords(c, today, { dates: false })}</span> : null}
                  </span>
                </span>{" "}
                <LikelyLine w={likely?.get(c.key)} today={today} />
              </span>
              <CaretRightIcon weight="bold" className="mr-2 size-5 shrink-0 self-center text-muted-foreground group-hover/row:text-foreground max-[359px]:hidden sm:mr-3" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
