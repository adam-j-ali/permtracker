"use client";

/**
 * Under an H-1B case's own steps while one waits: when a petition not yet filed can be (h1bPetitionWindow), the LCA's legal clock (DOL decides within 7 working days of receiving
 * it, 20 CFR 655.740(a)(1), read Dec 14 2026) and how long an H-1B petition took for the people who shared their dates,
 * with premium processing and without (the hourly build's h1b-premium and h1b-regular steps). Nothing once both are
 * decided, and no reported line when too few people have reported it. Where enough of them share this petition's premium
 * choice, the line gives the day half were approved by, counted from this petition's own filing (ownH1bPace), and says so
 * once that day has passed. A case that says which kind of petition it is (convex/lib/petitionKind.ts) reads USCIS's own
 * time for that kind; one that doesn't is asked beside the range.
 */
import { Fragment, type ReactNode } from "react";

import { ExpectedSign } from "@/components/data/ExpectedSign";
import { KeepWhole } from "@/components/ui/keep-whole";
import { h1bPetitionWindow } from "@convex/lib/road/h1bPetitionWindow";
import { useStepFigures } from "@/hooks/useStepFigures";
import { h1bPaceLead, LCA_LIMIT_LINE, ownH1bPace, visaPetitionWhen, type ReportedStep } from "@/lib/caseStepEstimates";
import { PETITION_KIND_HINTS, PETITION_KIND_LABEL, petitionKindChoices, petitionKindOf } from "@convex/lib/petitionKind";
import type { Id } from "@convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { FactEditor, useFactEditing } from "./Fact";
import { FormShares } from "./FormShares";
import { fmtISODate } from "./case-detail-utils";
import { formatInt } from "@/lib/format";

const median = (r: ReportedStep | null | undefined, words: string): string | null =>
  r && r.median !== null ? `${formatInt(r.median)} days ${words} (${formatInt(r.n)} ${r.n === 1 ? "person" : "people"})` : null;

interface H1bWaitNoteProps {
  caseData: Record<string, unknown>;
  today: string;
  premiumKept?: boolean;
  /** Whether the case may keep its kind of petition yet (usePetitionKindOpen), and the case to save it on. */
  kindOpen?: boolean;
  caseId?: string;
}

export function H1bWaitNote({ caseData, today, premiumKept = false, kindOpen = false, caseId }: H1bWaitNoteProps): ReactNode {
  const { open: asking, root, start, done } = useFactEditing();
  const lcaWaiting = Boolean(caseData.lcaFilingDate) && !caseData.lcaCertificationDate;
  const petitionWaiting = Boolean(caseData.h1bFilingDate) && !caseData.h1bApprovalDate && !caseData.h1bDenialDate;
  const { figures } = useStepFigures(petitionWaiting, null, null);
  const window = h1bPetitionWindow(caseData, today);
  if (!lcaWaiting && !petitionWaiting && !window) return null;
  const own = petitionWaiting ? ownH1bPace(caseData, figures?.h1b, premiumKept) : null;
  const parts = petitionWaiting && !own ? [median(figures?.h1b?.premium, "with premium processing"), median(figures?.h1b?.regular, "without")].flatMap((x) => x ?? []) : [];
  // USCIS's time for the very kind stands beside what people reported; the range over every kind only in its place.
  const kind = petitionKindOf(caseData);
  const when = visaPetitionWhen(caseData, figures, today, fmtISODate);
  const posted = own && !kind ? null : when;
  const ask = kindOpen && caseId && !kind && when !== null;
  const passed = own !== null && own.by < today;
  return (
    <div ref={root} className="space-y-2 text-base">
      {lcaWaiting ? (
        <p>
          <KeepWhole>{LCA_LIMIT_LINE}</KeepWhole>
        </p>
      ) : null}{" "}
      {window?.map((line) => (
        <Fragment key={line}>
          <p>
            <KeepWhole>{line}</KeepWhole>
          </p>{" "}
        </Fragment>
      ))}{" "}
      {own ? (
        <p>
          <KeepWhole>{h1bPaceLead(own, today)}</KeepWhole>{" "}
          <b className="whitespace-nowrap">{fmtISODate(own.by)}</b>.{passed ? " That day has passed." : ""}
        </p>
      ) : null}{" "}
      {posted ? (
        // Once the kind is picked, its own time takes the button's place and the focus.
        <p {...(kind ? { "data-private": true, "data-fact": "petitionKind", tabIndex: -1 } : {})}>
          <KeepWhole>{posted.line}</KeepWhole>
        </p>
      ) : null}{" "}
      {posted ? <ExpectedSign w={posted.w} today={today} /> : null}{" "}
      {ask && asking ? (
        <div>
          <p className="mb-2 text-sm text-soft">
            <KeepWhole>{PETITION_KIND_HINTS.h1b}</KeepWhole>
          </p>{" "}
          <FactEditor caseData={{ ...caseData, _id: caseId as Id<"cases"> }} field="petitionKind" label={PETITION_KIND_LABEL} kind={petitionKindChoices("h1b")} onDone={done} />
        </div>
      ) : ask ? (
        <Button type="button" variant="outline" size="sm" data-fact="petitionKind" className="min-h-11" onClick={() => start("petitionKind")}>
          <KeepWhole>{"Pick the kind of H-1B petition"}</KeepWhole>
        </Button>
      ) : null}{" "}
      {parts.length > 0 ? (
        <p>
          <KeepWhole>{`For the people who shared their dates, half the H-1B petitions took ${parts.join(", and ")}, or less.`}</KeepWhole>
        </p>
      ) : null}{" "}
      {petitionWaiting ? <FormShares form="I-129" /> : null}
    </div>
  );
}
