"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useQuery } from "convex/react";
import { ArrowRightIcon, CheckIcon, ImageSquareIcon, XIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { api } from "@convex/_generated/api";
import { analystReviewQueue } from "@convex/lib/dolProcessingTimes";
import { analytics } from "@/lib/analytics";
import { formatAsOf, formatMonth } from "@/lib/dolFormat";
import { milestoneFor, milestonePicture, spanWords, tookWords, waitShareLine, type Milestone, type MilestoneRoadStep, type MilestoneSeen } from "@/lib/greenCard/milestone";
import { readerToday } from "@/lib/readerToday";

// Drawn only when asked for, as the case page's own timeline picture is, so the home doesn't carry the picture code.
const TimelinePictures = dynamic(() => import("@/components/tools/TimelinePictures").then((m) => m.TimelinePictures), {
  ssr: false,
  loading: () => <p className="mt-4 text-base">Drawing your picture&hellip;</p>,
});

/** Each step's news in the person's own words, for them to copy and send where they like. */
const MILESTONE_SAYS: Readonly<Record<string, string>> = {
  pwd: "My wage determination was just issued",
  perm: "My case was just certified",
  i130: "My I-130 was just approved",
  i140: "My I-140 was just approved",
  i485: "My green card was just approved",
  consular: "My immigrant visa was just issued",
  card: "My green card just arrived",
  asylum: "My asylum case was just decided",
  tpsDecision: "My TPS was just approved",
  dacaDecision: "My DACA was just approved",
  n400Decision: "My N-400 was just approved",
  n400Oath: "I just took the oath of citizenship",
  o1Decision: "My O-1 was just approved",
  h4Decision: "My H-4 work permit was just approved",
  k1Decision: "Our I-129F was just approved",
  optDecision: "My OPT was just approved",
};

/** "My case was just certified, notice from PERM Tracker.": no name, number or date. */
function newsWords(m: Milestone): string {
  const said = m.id === "i140" ? `My ${m.name} was just approved` : (MILESTONE_SAYS[m.id] ?? `${m.title} on my case`);
  return `${said}, notice from PERM Tracker.`;
}

const storeKey = (road: string) => `pt-milestones-${road}`;

function read(key: string): MilestoneSeen | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<MilestoneSeen>;
    return { done: Array.isArray(v.done) ? v.done.filter((x): x is string => typeof x === "string") : [], open: typeof v.open === "string" ? v.open : null };
  } catch {
    return null;
  }
}

function write(key: string, seen: MilestoneSeen): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(seen));
  } catch {
    /* a browser that keeps nothing: no milestone is ever said, and nothing breaks */
  }
}

/**
 * The step on this road that cleared since the person last looked (milestoneFor), kept in this browser by the road's
 * case id, never a number. `close` says it's been read, so it isn't shown again.
 */
export function useMilestone(road: string | null, steps: readonly MilestoneRoadStep[] | null): { milestone: Milestone | null; close: () => void } {
  const [milestone, setMilestone] = useState<Milestone | null>(null);
  const signature = steps ? steps.map((s) => `${s.id}:${s.state}:${s.ended ?? ""}`).join("|") : "";
  useEffect(() => {
    if (!road || !steps || steps.length === 0) return;
    const key = storeKey(road);
    const { show, keep } = milestoneFor(read(key), steps, readerToday());
    write(key, keep);
    setMilestone(show);
    // `steps` is read through its signature, so a new array of the same steps doesn't re-run this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [road, signature]);
  const close = useCallback(() => {
    if (!road || !steps) return;
    write(storeKey(road), { done: steps.filter((s) => s.state === "done").map((s) => s.id), open: null });
    setMilestone(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [road, signature]);
  return { milestone, close };
}

/**
 * A step on the person's own road just cleared: a calm card saying so, how long it took, what's next and roughly when,
 * and a picture of it to share (the timeline pictures: the step and its days, no number, no name). Nothing on it moves.
 */
export function MilestoneCard({
  m,
  nextWhen,
  showNext = true,
  onClose,
  headingAs: H = "h2",
}: {
  m: Milestone;
  /** Roughly when the next step comes, as the home says it ("Likely January to March 2027."), when it has an honest
   *  estimate; nothing otherwise. */
  nextWhen?: string | null;
  /** False where the answer card right after it already says what's next (the home), so the line isn't said twice. */
  showNext?: boolean;
  onClose: () => void;
  headingAs?: "h2" | "h3";
}): ReactNode {
  const [picture, setPicture] = useState(false);
  // DOL's own month, for the PERM line alone; the line stands without it while it loads or if it's missing.
  const times = useQuery(api.dolProcessingTimes.getLatest, m.id === "perm" ? {} : "skip");
  const month = formatMonth(analystReviewQueue(times?.permQueues ?? [])?.priorityDate);
  const asOf = formatAsOf(times?.permAsOf);
  const waitLine = waitShareLine(m, month && asOf ? { month, asOf } : null);
  return (
    <section aria-labelledby="milestone-title" className="object relative p-5 sm:p-7" data-milestone={m.id}>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="absolute right-2 top-2 inline-flex size-11 items-center justify-center text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <XIcon aria-hidden="true" weight="bold" className="size-5" />
      </button>{" "}
      <div className="grid grid-cols-[auto_1fr] items-center gap-x-4 sm:items-start [&>*]:min-w-0">
        <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center border-2 border-foreground bg-[var(--chart-green)] text-[#141414] sm:size-12">
          <CheckIcon weight="bold" className="size-6" />
        </span>{" "}
        <div className="pr-10">
          <p className="text-sm font-semibold text-data-good-ink">Congratulations</p>{" "}
          <H id="milestone-title" className="font-heading text-2xl font-bold leading-tight sm:text-3xl">
            <KeepWhole>{m.title}</KeepWhole>
          </H>
        </div>{" "}
        {/* Under the title on a computer; the whole width on a phone, where the badge's column would squeeze it. */}
        <div className="col-span-2 sm:col-span-1 sm:col-start-2">
          <p className="mt-3 max-w-2xl text-base sm:mt-2">
            <KeepWhole>{m.days !== null ? `It took ${tookWords(m.days)}. ${spanWords(m)}` : spanWords(m)}</KeepWhole>
          </p>{" "}
          {m.next && showNext ? (
            <p className="mt-3 flex items-start gap-2 text-base font-semibold">
              <ArrowRightIcon aria-hidden="true" weight="bold" className="mt-1 size-4 shrink-0 text-primary-text" />{" "}
              <span>
                <KeepWhole>{`Next: ${m.next.name}.`}</KeepWhole>{" "}
                {nextWhen ? (
                  <span className="block font-normal text-muted-foreground">
                    <KeepWhole>{nextWhen}</KeepWhole>
                  </span>
                ) : null}
              </span>
            </p>
          ) : null}
        </div>
      </div>{" "}
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3 sm:pl-16">
        <p className="min-w-0 basis-full text-base">
          <KeepWhole>{`“${newsWords(m)}”`}</KeepWhole>
        </p>{" "}
        <CopyButton text={newsWords(m)} label="Copy the words" className="min-h-11" />{" "}
        {picture ? null : (
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => {
              setPicture(true);
              analytics.capture("milestone_picture_opened", { step: m.id });
            }}
          >
            <ImageSquareIcon aria-hidden="true" weight="bold" className="size-[18px]" /> Make a picture to share
          </Button>
        )}
        {waitLine ? (
          <>
            {" "}
            <p className="min-w-0 basis-full break-words text-base">
              <KeepWhole>{waitLine}</KeepWhole>
            </p>{" "}
            <CopyButton text={waitLine} label="Copy the line with your wait" className="min-h-11" />
          </>
        ) : null}
      </div>
      {picture ? <TimelinePictures cards={[milestonePicture(m)]} event="milestone_picture_shared" className="mt-6" /> : null}
    </section>
  );
}
