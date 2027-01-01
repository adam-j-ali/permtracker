"use client";

import Link from "next/link";
import { ArrowRightIcon, CaretDownIcon } from "@phosphor-icons/react";

import { greenCardPathOf } from "@convex/lib/perm";
import { PlaceSteps } from "@/components/community/PlaceSteps";
import { KeepWhole } from "@/components/ui/keep-whole";
import { heldUrl, useHeldFrames } from "@/hooks/useHeldFrames";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { useSavedFactUse } from "@/hooks/useSavedFactUse";
import { formatDays } from "@/lib/format";
import { placeStepsOf } from "@/lib/formSteps";
import { windowText } from "@/lib/reportedSummary";
import { stepFiguresRequestOf } from "@/lib/stepFiguresRequest";
import { placeName, type PlaceStanding, type StepAt } from "@/lib/stepPlaces";
import { officeByCode, theOffice } from "@/lib/uscisOffices";
import { cn } from "@/lib/utils";
import { SavedFactAsk } from "./SavedFactAsk";
import { countWords } from "@convex/lib/format";

interface CasePlace {
  /** The place as /api/place-steps takes it. */
  key: string;
  where: string;
  href: string | null;
  basis: "employment" | "family";
  /** The step the one line answers with, and the steps the table lists. */
  lead: string;
  ids: string[];
}

/**
 * Where a case waits now, and whose reports stand beside it; null with no place saved or a basis nobody reports. Its
 * consulate only when the account allows that use (`consulateTimes`, convex/lib/savedFactUses.ts).
 */
export function placeOfCase(c: Record<string, unknown>, consulates: boolean): CasePlace | null {
  const { reported, office } = stepFiguresRequestOf(c);
  if (!reported || c.cardReceivedDate) return null;
  const path = greenCardPathOf(c as Parameters<typeof greenCardPathOf>[0]);
  const known = office ? officeByCode(office.code) : undefined;
  if (path === "adjustment" && known) {
    return {
      key: `office:${known.code}`,
      where: theOffice(known),
      href: placeName("office", known.code).href,
      basis: reported,
      lead: "i485-gc",
      ids: placeStepsOf("I-485"),
    };
  }
  if (consulates && path === "consular" && typeof c.consularPost === "string" && c.consularPost) {
    const { name, href } = placeName("post", c.consularPost);
    return { key: `post:${c.consularPost}`, where: `the consulate in ${name}`, href, basis: reported, lead: "nvc-interview", ids: ["nvc-interview", "nvc-interview-eb", "consular-visa"] };
  }
  return null;
}

/** The one line: the lead step's middle wait there, or how many reported it when that's too few to time. */
export function placeLine(steps: readonly StepAt[], lead: string): string {
  const step = steps.find((s) => s.id === lead);
  if (step && step.median !== null) {
    const nine = step.p90 === null ? "" : `, and 9 in 10 took ${formatDays(step.p90)} or less`;
    return `${step.label}: ${formatDays(step.median)} for half of people${nine}. ${countWords(step.n, "person", "people")} reported this step in ${windowText(step.windowDays)}.`;
  }
  if (steps.length === 0) return "Nobody has reported a case there yet.";
  return step ? `${step.label}: only ${countWords(step.n, "person", "people")} reported this step there, too few to time. Other steps are inside.` : "Nobody has reported a decision there yet. Other steps are inside.";
}

/**
 * On a saved case, firm's or person's own: how long each step took for the people who reported theirs at the same field
 * office (or consulate), in one line that opens into every step. These are the figures the office's public page shows,
 * read from the same stored list, family-based apart from employment-based. Only the place's code is asked for: no date,
 * number or case leaves the page.
 */
export function PlaceStepsForCase({ caseData, className }: { caseData: Record<string, unknown>; className?: string }) {
  const use = useSavedFactUse("consulateTimes");
  const place = placeOfCase(caseData, use.on);
  const got = usePublicQuery<PlaceStanding>(place ? `/api/place-steps?${new URLSearchParams({ place: place.key, basis: place.basis })}` : "skip");
  const frames = !!place && place.basis === "employment" && place.key.startsWith("office:");
  const held = useHeldFrames(frames ? heldUrl({ steps: place.ids, place: place.key }) : "skip");
  if (!place) return use.ask && placeOfCase(caseData, true) ? <SavedFactAsk uses={["consulateTimes"]} className={className} /> : null;
  const kind = place.basis === "family" ? "family-based" : "employment-based";
  // An answer in another shape is a failed read, never "nobody has reported".
  const data = Array.isArray(got.data?.steps) ? got.data : undefined;
  const steps = place.ids.flatMap((id) => data?.steps.find((s) => s.id === id) ?? []);
  const line = got.failed || (got.data && !data) ? "These couldn't be read just now. Reload the page in a minute." : data ? placeLine(steps, place.lead) : "Reading people's reports.";
  const head = (
    <span className="min-w-0">
      <span className="block text-base font-bold">
        <KeepWhole>{`How long each step takes at ${place.where}`}</KeepWhole>
      </span>{" "}
      <span className="block text-base" aria-live="polite">
        <KeepWhole>{line}</KeepWhole>
      </span>
    </span>
  );
  if (steps.length === 0) return <div className={cn("border-2 border-border bg-card p-3", className)}>{head}</div>;
  return (
    <details className={cn("group border-2 border-border bg-card", className)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-start justify-between gap-3 p-3 [&::-webkit-details-marker]:hidden">
        {head}
        <CaretDownIcon className="mt-1 size-5 shrink-0 fold-caret" weight="bold" aria-hidden="true" />
      </summary>{" "}
      <div className="border-t-2 border-border p-3">
        <PlaceSteps
          place={place.key}
          rows={steps}
          today={data!.today}
          caption={`Every step people reported at ${place.where}`}
          frames={frames}
          held={held}
        />{" "}
        <p className="text-sm text-muted-foreground">
          <KeepWhole>{place.key.startsWith("post:") ? "Every visa category together." : `From ${kind} cases.`}</KeepWhole>{" "}
          {place.href ? (
            <Link href={place.href} className="link inline-flex min-h-11 items-center gap-1">
              {`Everything about ${place.where}`} <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
            </Link>
          ) : null}
        </p>
      </div>
    </details>
  );
}
