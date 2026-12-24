import Link from "next/link";
import { CaretRightIcon } from "@phosphor-icons/react/ssr";

import { BoldPicture } from "@/components/ui/bold-picture";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formPicture } from "@/lib/dayPictures";
import { WHOSE_WORDS, type CaseCard, type CaseCardTone } from "@/lib/myCase/caseCards";
import { caseTimeWords, caseUpdateWords } from "@/lib/myCase/casesPicture";
import { cn } from "@/lib/utils";

const EDGE: Readonly<Record<CaseCardTone, string>> = { good: "bg-chart-green", waiting: "bg-chart-yellow", bad: "bg-chart-red", ended: "bg-chart-purple" };

/**
 * Every form the person has filed, a short row each, so a phone shows several at once: the form, where it stands and
 * how long it's been. The colour repeats the status beside it, never says it alone. Each row opens its case.
 */
export function CasesAtAGlance({ cards, today }: { cards: readonly CaseCard[]; today: string }) {
  if (cards.length < 2) return null;
  return (
    <section aria-label="At a glance">
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 [&>*]:min-w-0">
        {cards.map((c) => (
          <li key={c.key}>
            <Link href={`/cases/${c.caseId}`} className="group/row flex min-h-16 border-2 border-foreground bg-card shadow-hard-sm transition-colors hover:bg-tint focus-visible:outline-2">
              <span aria-hidden="true" className={cn("w-3 shrink-0 border-r-2 border-foreground", EDGE[c.tone])} />
              <BoldPicture name={formPicture(c.form)} className="flex w-14 shrink-0 items-center border-r-2 border-foreground p-1 max-[359px]:w-12 sm:w-20" />
              <span className="flex min-w-0 flex-1 items-start justify-between gap-3 px-3 py-2">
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
              </span>
              <CaretRightIcon weight="bold" className="mr-2 size-5 shrink-0 self-center text-muted-foreground group-hover/row:text-foreground max-[359px]:hidden sm:mr-3" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
