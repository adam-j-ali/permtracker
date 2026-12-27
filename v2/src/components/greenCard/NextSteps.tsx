"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { CaretDownIcon, CaretRightIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import { useRef, useState } from "react";

import { editOwnCaseHref } from "@/components/cases/CaseActions";
import { ForCase } from "@/components/greenCard/ForCase";
import { StepUsualLine } from "@/components/timeline/StepLeg";
import { BoldPicture, pictureGround } from "@/components/ui/bold-picture";
import { buttonVariants } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { stepPicture } from "@/lib/dayPictures";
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
 * "What's next": the steps still ahead in order, one card with a part for each, its picture and when it's likely or,
 * with nothing to date it from, how long it usually takes. The facts that would date them are asked for at the card's
 * foot, in boxes that save to the case.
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
  const asked = facts.length > 0 && caseId !== null;
  if (next.length === 0 && !asked && !filed) return null;
  const only = next.length === 1 ? next[0]! : null;
  if (named && !saved && only && !only.window && !only.usual && !only.note && !only.href && facts.length === 0 && !filed) return null;
  return (
    <section aria-labelledby="whats-next">
      <H id="whats-next" ref={heading} tabIndex={-1} className={cn(SECTION_TITLE, "outline-none")}>
        What&apos;s next
      </H>{" "}
      <ForCase whose={whose} />{" "}
      <div className="object @container mt-5 [&>*+*]:border-t-2 [&>*+*]:border-foreground">
        {next.length > 0 ? (
          <ol className="grid grid-cols-1 [&>*]:min-w-0 @3xl:auto-cols-fr @3xl:grid-flow-col">
            {next.map((s, i) => (
              <Step key={s.key} s={s} first={i === 0} alone={next.length === 1} note={shared ? null : (s.note ?? null)} facts={facts} />
            ))}
          </ol>
        ) : null}{" "}
        {shared ? (
          <p className="px-4 py-3 text-base text-soft sm:px-6">
            <KeepWhole>{shared}</KeepWhole>
          </p>
        ) : null}{" "}
        {asked ? (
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
        {filed ? (
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 bg-tint px-4 py-4 sm:px-6" data-asks="">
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
      </div>{" "}
      <p role="status" className="sr-only">
        {saved ? "Saved to your case." : ""}
      </p>
    </section>
  );
}

/**
 * One step: its picture on its own ground, its name, when it's likely or how long it usually takes, and what that rests
 * on. Side by side on a computer with the picture on top, stacked on a phone with it on the left; an arrow on the edge
 * between two says which comes after.
 */
function Step({ s, first, alone, note, facts }: { s: HomeNextStep; first: boolean; alone: boolean; note: string | null; facts: readonly HomeFact[] }) {
  const figure = s.window ? `Likely ${s.window}` : s.usual ? `Usually ${s.usual.figure}` : null;
  const rests = s.window ? note : s.usual ? s.usual.source : s.asks ? `Depends on your ${facts.map((f) => FACT_WORDS[f]).join(" and ")}` : note;
  const picture = stepPicture({ key: s.key, name: s.label });
  return (
    <li
      className={cn(
        "relative grid grid-cols-[4.5rem_minmax(0,1fr)] sm:grid-cols-[6rem_minmax(0,1fr)]",
        !alone && "@3xl:grid-cols-1 @3xl:grid-rows-[auto_1fr]",
        !first && "border-t-2 border-foreground @3xl:border-l-2 @3xl:border-t-0",
      )}
    >
      {first ? null : (
        <span
          aria-hidden="true"
          className="absolute -top-[15px] left-[calc(2.25rem-14px)] grid size-7 place-items-center border-2 border-foreground bg-card sm:left-[calc(3rem-14px)] @3xl:-left-[15px] @3xl:top-[calc(3rem-14px)]"
        >
          <CaretDownIcon weight="bold" className="size-4 @3xl:hidden" /> <CaretRightIcon weight="bold" className="hidden size-4 @3xl:block" />
        </span>
      )}{" "}
      <div
        className={cn("flex items-center justify-center border-r-2 border-foreground bg-(--ground) p-2.5 dark:bg-(--ground-dark)", !alone && "@3xl:h-24 @3xl:border-b-2 @3xl:border-r-0")}
        style={pictureGround(picture)}
      >
        <BoldPicture name={picture} flat className={cn("w-full bg-transparent! dark:bg-transparent!", !alone && "@3xl:w-20")} />
      </div>{" "}
      <div className="px-4 py-4 sm:px-6 sm:py-5">
        <p className="font-heading text-lg font-bold leading-snug">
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
          <StepUsualLine figure={figure} source={rests ?? null} className="mt-1" />
        ) : rests ? (
          <p className="mt-1 text-base text-soft">
            <KeepWhole>{rests}</KeepWhole>
          </p>
        ) : null}
      </div>
    </li>
  );
}
