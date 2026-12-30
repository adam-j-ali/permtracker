"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { ArrowRightIcon, LightningIcon } from "@phosphor-icons/react";

import { buttonVariants } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { analytics } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import type { QuizDoor } from "@convex/lib/quizResults";
import { CARD_TITLE } from "@/lib/pageTitle";

/** Where the box sits: the page's own wait, or dead end, it offers a way past. A case's answer holds the link alone, in a fold. */
export type SkipFrom = Exclude<QuizDoor, "case">;

const COPY: Record<SkipFrom, { title: string; lead: (wait?: string) => string; body: string }> = {
  perm: {
    title: "Skip the PERM wait?",
    lead: (wait) => (wait ? `PERM is taking ${wait} now.` : "PERM takes many months."),
    body: "Some people don't need PERM at all: the NIW and EB-1A let you petition for yourself, with no employer and no test of the job market.",
  },
  pwd: {
    title: "Skip the wage request and PERM?",
    lead: (wait) => (wait ? `A wage request is taking ${wait} now, and PERM comes after it.` : "A wage request comes before PERM."),
    body: "Self-petitions (the NIW and EB-1A) need neither: no wage request, no PERM, no employer.",
  },
  timeline: {
    title: "Skip the PERM wait?",
    lead: () => "PERM is the longest step on this road.",
    body: "The NIW and EB-1A let some people petition for themselves, with no PERM at all.",
  },
  bulletin: {
    title: "Waiting for your date?",
    lead: () => "Each category keeps its own line.",
    body: "EB-1A, for extraordinary ability, has a line of its own, and like the NIW it needs no employer or PERM.",
  },
  "paused-employer": {
    title: "A green card without an employer?",
    lead: () => "This company filed no PERM in the last 12 months.",
    body: "The NIW and EB-1A need no employer and no PERM: some people can petition for themselves.",
  },
  month: {
    title: "Try another way while you wait?",
    lead: () => "The NIW and EB-1A let some people petition for themselves, with no employer.",
    body: "Filing one doesn't stop your PERM.",
  },
};

/** The way into the quiz, counted with the page it was opened from. */
export function QuizDoorLink({ from, className }: { from: QuizDoor; className?: string }) {
  return (
    <IntentLink
      href={`/tools/which-green-card?from=${from}`}
      onClick={() => analytics.capture("skip_wait_open", { from })}
      className={cn(buttonVariants(), "h-auto min-h-11 whitespace-normal py-2 text-left", className)}
    >
      See which green card fits <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4 shrink-0" />
    </IntentLink>
  );
}

/**
 * The "skip the wait?" door, where a page shows a wait or an employer that stopped filing: into the green card quiz (/tools/which-green-card), whose
 * answers are matched against the regulation's definitions, never a verdict. Each open is counted with the page it
 * came from (`skip_wait_open`), and the quiz counts the answers that point past PERM (`skip_check_result`), so how
 * many it would serve is known before anything more is built.
 */
export function SkipTheWait({ from, wait, className }: { from: SkipFrom; wait?: string; className?: string }) {
  const c = COPY[from];
  return (
    // Laid out by its own width, not the screen's: in a half-width cell beside a figure, the button set beside the words
    // squeezed them into a narrow column and stretched the figure next to it.
    <aside aria-labelledby={`skip-wait-${from}`} className={cn("object mt-6 max-w-3xl @container", className)}>
      <div className="grid grid-cols-1 gap-4 p-5 [&>*]:min-w-0 @lg:grid-cols-[minmax(0,1fr)_auto] @lg:items-center @lg:p-6">
        <div className="flex gap-3">
          <LightningIcon aria-hidden="true" weight="bold" className="mt-1 size-6 shrink-0 text-primary-text" />{" "}
          <div className="min-w-0">
            <h2 id={`skip-wait-${from}`} className={CARD_TITLE}>
              <KeepWhole>{c.title}</KeepWhole>
            </h2>{" "}
            <p className="mt-1 text-base leading-relaxed">
              <KeepWhole>{`${c.lead(wait)} ${c.body}`}</KeepWhole>
            </p>
          </div>
        </div>{" "}
        <QuizDoorLink from={from} />
      </div>
    </aside>
  );
}
