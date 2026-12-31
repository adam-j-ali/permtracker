import type { ReactNode } from "react";
import { ArrowDownIcon } from "@phosphor-icons/react/ssr";

import { FoldCaret } from "@/components/data/Fold";
import { ExpectedSign } from "@/components/data/ExpectedSign";
import { WindowBar } from "@/components/data/WindowBar";
import { RoadStations } from "@/components/greenCard/JourneyMap";
import { KeepWhole } from "@/components/ui/keep-whole";
import { stepAt, type RoadViewStep, type RoadWindow } from "@/lib/caseRoadView";
import { stepAnswer, stepWindow, type LongWait, type StepAnswer } from "@/lib/greenCard/answer";
import { CARD_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";
import { shortDate } from "@convex/lib/months";
import { DatedSteps } from "@/components/timeline/RoadSteps";
import type { PlainLeg } from "@/components/timeline/useRoadLegs";
import { roadStepId, type MyRoadStep } from "@/lib/myCase/road";
import { myStepAnchor, stepAnchor } from "@/lib/cases/stepLink";

/**
 * Where a case is, said once: its road as one line of pictures, when the step it's at should end, what else that step
 * waits on, and every step's dates one press away. The case manager's overview and a client's read-only view of the same
 * case both draw it, from the same estimate (roadEstimateWindow, roadStepLines); the client's page has its steps in full
 * under it, so it takes no `legs`.
 */
export function RoadNow({
  title,
  steps,
  legs,
  window: w,
  lines: said = {},
  long = null,
  under = {},
  today,
  mine = false,
  workedOut,
  hrefFor = legs ? (key) => `#${stepAnchor(key)}` : undefined,
}: {
  title: string;
  steps: readonly RoadViewStep[];
  /** The same road as legs (plainLegs), for the fold of every step and its dates. */
  legs?: readonly PlainLeg[];
  /** When the step it's at is likely decided; null with no dated estimate. */
  window: RoadWindow | null;
  /** Each step's estimate or ask, in a sentence. */
  lines?: Partial<Record<string, string>>;
  /** A step DOL's line has gone past: since when it has waited (longWait). */
  long?: LongWait | null;
  /** What else goes under a step: whether USCIS can be asked about it yet. */
  under?: Partial<Record<string, ReactNode>>;
  today: string;
  /** The reader's own road ("You're here"), or one they keep for someone else. */
  mine?: boolean;
  /** The card lower on the page that draws this estimate and says how it's worked out. */
  workedOut?: string;
  /** Where each station goes: the step in the fold of dates below, or where the page draws its steps itself. */
  hrefFor?: (key: string) => string;
}) {
  const at = stepAt(steps);
  // The sentences are written to the person waiting; on a case kept for someone else they say "the".
  const lines = mine ? said : Object.fromEntries(Object.entries(said).map(([id, line]) => [id, line?.replace(/\byour\b/g, "the")]));
  const answered = steps.find((s) => s.id === (w?.step ?? long?.step));
  const barWindow = w && answered ? stepWindow(w, answered.started) : null;
  const answer: StepAnswer | null = answered
    ? stepAnswer({ nowLine: lines[answered.id] ?? " ", nowWindow: barWindow && { ...barWindow, today }, nowLong: w ? null : long, nvc: null }, answered)
    : null;
  /** What a step says besides the answer above it. */
  const noteOf = (id: string): ReactNode => {
    const line = answer && id === answered?.id ? undefined : lines[id];
    if (!line && !under[id]) return null;
    return (
      <>
        {line ? (
          <p className="text-base">
            <KeepWhole>{line}</KeepWhole>
          </p>
        ) : null}{" "}
        {under[id]}
      </>
    );
  };
  // Several steps can be under way at once (an I-140 filed with the I-485): each says its own.
  const notes = steps.filter((s) => s.state === "now" && noteOf(s.id));
  const shown = new Set<string>(notes.map((s) => s.id));
  const family = steps.some((s) => s.id === "i130");
  const idOf = (key: string) => roadStepId(key as MyRoadStep["key"], family) ?? key;
  // The wait against today: beside the answer where nothing else is, else under it. A phone leaves it to the card lower
  // down when there is one.
  const bar = barWindow ? <WindowBar w={barWindow} today={today} className="mt-3 max-w-3xl" /> : null;
  return (
    <section aria-labelledby="road-title" className="object p-4 pb-2 sm:px-6 sm:pt-6 sm:pb-3">
      <h2 id="road-title" className={CARD_TITLE}>
        {title}
      </h2>{" "}
      <RoadStations
        steps={steps.map((s) => ({ key: s.id, name: s.name, state: s.state, day: shortDate(s.state === "now" ? s.started : s.ended) }))}
        label={mine ? "Your case, step by step" : "The case, step by step"}
        mine={mine}
        className="mt-4"
        hrefFor={hrefFor}
      />{" "}
      {answer || notes.length > 0 ? (
        <div className="mt-5 flex flex-wrap gap-x-12 gap-y-5 border-t-2 border-border pt-4 [&>*]:min-w-0">
          {answer ? (
            <div className="flex-1 basis-full lg:basis-0">
              <h3 className="text-base font-semibold text-muted-foreground">
                <KeepWhole>{answer.label ?? at?.name ?? ""}</KeepWhole>
              </h3>{" "}
              <p className="mt-1 font-heading text-2xl font-bold leading-tight sm:text-3xl">
                <KeepWhole>{answer.figure}</KeepWhole>
              </p>{" "}
              <ExpectedSign w={barWindow} stage={answer.stage} today={today} className="mt-2" />{" "}
              {answer.note?.trim() ? (
                <p className="mt-1 max-w-3xl text-base">
                  <KeepWhole>{answer.note}</KeepWhole>
                </p>
              ) : null}{" "}
              {workedOut ? (
                <a href={workedOut} className="link mt-1 inline-flex min-h-11 items-center gap-1.5 text-base font-semibold">
                  How this is worked out <ArrowDownIcon className="size-4 shrink-0" weight="bold" aria-hidden="true" />
                </a>
              ) : null}{" "}
              {notes.length > 0 ? bar : null}
            </div>
          ) : null}{" "}
          {bar && notes.length === 0 ? <div className={cn("flex-1 basis-full self-center lg:basis-0", workedOut && "max-lg:hidden")}>{bar}</div> : null}{" "}
          {notes.length > 0 ? (
            <div className="flex-1 basis-full space-y-5 lg:basis-0">
              {notes.map((s) => (
                <div key={s.id}>
                  {answer && s.id === answered?.id ? null : (
                    <h3 className="font-heading text-lg font-bold">
                      <KeepWhole>{s.name}</KeepWhole>
                    </h3>
                  )}{" "}
                  {noteOf(s.id)}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}{" "}
      {legs ? (
        <details className="group/fold mt-4 border-t-2 border-border pt-2">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-base font-semibold [&::-webkit-details-marker]:hidden">
            Every step and its dates <FoldCaret className="size-4" />
          </summary>{" "}
          <div className="mt-3 pb-3">
            <DatedSteps
              legs={legs}
              today={today}
              label="The case, step by step, with its dates"
              idOf={(key) => myStepAnchor(key as MyRoadStep["key"], family)}
              noteOf={(key) => {
                const id = idOf(key);
                return shown.has(id) ? null : noteOf(id);
              }}
            />
          </div>
        </details>
      ) : null}
    </section>
  );
}
