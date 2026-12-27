"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { PencilSimpleIcon } from "@phosphor-icons/react";
import { useRef, useState } from "react";

import { editOwnCaseHref } from "@/components/cases/CaseActions";
import { ForCase } from "@/components/greenCard/ForCase";
import { buttonVariants } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import type { HomeFact, HomeNextStep, HomePlace } from "@/lib/greenCard/home";
import type { CaseName } from "@/lib/myCase/whose";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";

// Its boxes are the case page's own (MyCaseDetails), loaded only for a case that's missing a fact.
const MissingFacts = dynamic(() => import("./MissingFacts").then((m) => m.MissingFacts), { ssr: false, loading: () => <div className="min-h-44" /> });

const FACT_WORDS: Record<HomeFact, string> = { ebCategory: "green card category", familyCategory: "family category", countryOfBirth: "country of birth" };

/** What the case is missing, each fact once: the steps and the bulletin's line may both want it. */
function factsMissing(next: readonly HomeNextStep[], places: readonly HomePlace[]): HomeFact[] {
  const all = [...next.map((s) => s.asks), ...places.map((p) => p.asks)];
  return [...new Set(all.filter((a): a is HomeFact => !!a && a !== "filed" && a !== "later"))];
}

/**
 * "What's next": the steps still ahead in order, each with when it's likely or, with nothing to date it from, how long
 * it usually takes. The facts that would date them are asked for here, in boxes that save to the case.
 */
export function NextSteps({
  next,
  places,
  caseId,
  whose,
  headingAs: H,
  named = false,
}: {
  next: readonly HomeNextStep[];
  places: readonly HomePlace[];
  /** The case the steps are drawn from; null for a sample, which asks for nothing. */
  caseId: string | null;
  whose?: CaseName | null;
  headingAs: "h2" | "h3";
  /** The card above names the next step already, so one step with no time and nothing to add would only repeat it. */
  named?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [saved, setSaved] = useState(false);
  const facts = factsMissing(next, places);
  // The day the first form was filed is added on the case itself, beside its other dates.
  const filed = places.find((p) => p.asks === "filed" || p.asks === "later");
  // A note that isn't a fact to add, the same under every step, is said once under the list.
  const notes = next.filter((s) => !s.asks).map((s) => s.note).filter((n): n is string => !!n);
  const shared = notes.length > 1 && notes.length === next.length && new Set(notes).size === 1 ? notes[0]! : null;
  if (next.length === 0 && facts.length === 0 && !filed) return null;
  const only = next.length === 1 ? next[0]! : null;
  if (named && !saved && only && !only.window && !only.usual && !only.note && !only.href && facts.length === 0 && !filed) return null;
  return (
    <section aria-labelledby="whats-next">
      <H id="whats-next" ref={heading} tabIndex={-1} className={cn(SECTION_TITLE, "outline-none")}>
        What&apos;s next
      </H>{" "}
      <ForCase whose={whose} />{" "}
      {next.length > 0 ? (
        <div className="@container">
          <ol className="mt-5 grid grid-cols-1 [&>*]:min-w-0 @3xl:auto-cols-fr @3xl:grid-flow-col @3xl:gap-6">
            {next.map((s, i) => (
              <li key={s.label} className={cn("relative grid content-start gap-3 pb-7 last:pb-0 [&>*]:min-w-0 @3xl:grid-cols-1 @3xl:pb-0", next.length > 1 ? "grid-cols-[2rem_1fr]" : "grid-cols-1")}>
                {i < next.length - 1 ? (
                  <span aria-hidden="true" className="absolute bottom-0 left-[15px] top-8 w-0.5 bg-foreground @3xl:-right-6 @3xl:bottom-auto @3xl:left-8 @3xl:top-[15px] @3xl:h-0.5 @3xl:w-auto" />
                ) : null}{" "}
                {/* One step alone has no order to number. */}
                {next.length > 1 ? (
                  <span aria-hidden="true" className="relative flex size-8 items-center justify-center border-2 border-foreground bg-card font-mono text-sm font-bold">
                    {i + 1}
                  </span>
                ) : null}{" "}
                <Step s={s} note={shared ? null : (s.note ?? null)} facts={facts} />
              </li>
            ))}
          </ol>
        </div>
      ) : null}{" "}
      {shared ? (
        <p className="mt-5 max-w-3xl text-base text-muted-foreground">
          <KeepWhole>{shared}</KeepWhole>
        </p>
      ) : null}{" "}
      {facts.length > 0 && caseId ? (
        <MissingFacts
          caseId={caseId}
          facts={facts}
          onSaved={() => {
            // The boxes leave as the case fills in, so the reader is put back at the section they answered in.
            setSaved(true);
            heading.current?.focus();
          }}
        />
      ) : null}{" "}
      <p role="status" className="sr-only">
        {saved ? "Saved to your case." : ""}
      </p>{" "}
      {filed ? (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 bg-tint p-4 sm:p-5" data-asks="">
          <p className="max-w-3xl text-base">
            <KeepWhole>{filed.lines[0] ?? ""}</KeepWhole>
          </p>{" "}
          {filed.asks === "filed" && caseId ? (
            <Link href={editOwnCaseHref(caseId)} className={buttonVariants({ variant: "outline", size: "sm", className: "text-base" })}>
              <PencilSimpleIcon weight="bold" aria-hidden="true" /> Add the date
            </Link>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** One step: its name, when it's likely or how long it usually takes, and what that rests on. */
function Step({ s, note, facts }: { s: HomeNextStep; note: string | null; facts: readonly HomeFact[] }) {
  const figure = s.window ? `Likely ${s.window}` : s.usual ? `Usually ${s.usual.figure}` : null;
  const rests = s.window ? note : s.usual ? s.usual.source : s.asks ? `Depends on your ${facts.map((f) => FACT_WORDS[f]).join(" and ")}` : note;
  return (
    <div className="pt-0.5 @3xl:pt-0">
      <p className="text-base font-semibold">
        {s.href ? (
          // The tap target keeps its 44px; the negative margin keeps the step's lines as close as the others.
          <Link href={s.href} className="link -my-2.5 inline-flex min-h-11 items-center">
            <KeepWhole>{s.label}</KeepWhole>
          </Link>
        ) : (
          <KeepWhole>{s.label}</KeepWhole>
        )}
      </p>{" "}
      {figure ? (
        <p className="mt-0.5 font-heading text-lg font-bold leading-snug">
          <KeepWhole>{figure}</KeepWhole>
        </p>
      ) : null}{" "}
      {rests ? (
        <p className="mt-0.5 text-base text-muted-foreground">
          <KeepWhole>{rests}</KeepWhole>
        </p>
      ) : null}
    </div>
  );
}
