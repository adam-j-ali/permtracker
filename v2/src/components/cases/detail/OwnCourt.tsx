"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { PlusIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { asylumCourtProblems } from "@convex/lib/asylumCourt";
import { caseOutcomeProblems } from "@convex/lib/caseOutcomes";
import { HEARING_DATES_OPEN, type CourtHearing } from "@convex/lib/courtHearings";
import { isValidISODate } from "@convex/lib/dateValidation";
import { easternDay } from "@convex/lib/time";
import { CourtHearingsField } from "@/components/forms/sections/CourtHearingsField";
import { Button } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { useAsylumCourtClockOpen } from "@/hooks/useAsylumCourtClockOpen";
import { useCaseOutcomesOpen } from "@/hooks/useCaseOutcomesOpen";
import { plainError } from "@/lib/caseWriteErrors";
import { toast } from "@/lib/toast";

import type { CaseDetailData } from "./case-detail-types";
import { CourtHearingsCard } from "./CourtHearingsCard";

interface Draft {
  court: string | undefined;
  hearings: CourtHearing[];
  decided: string | undefined;
  remanded: string | undefined;
  /** The date on the Notice to Appear, and what the judge decided (convex/lib/caseOutcomes.ts). */
  notice?: string;
  judged?: string;
}

type CourtFacts = {
  _id?: unknown;
  caseBasis?: string;
  i589FilingDate?: string;
  immigrationCourt?: string;
  courtHearings?: CourtHearing[];
  asylumJudgeDecisionDate?: string;
  asylumRemandDate?: string;
  noticeToAppearDate?: string;
  judgeOutcome?: string;
};

/** Whether a case keeps a court, a hearing or what goes with them, so its card shows. */
export function hasCourt(c: Record<string, unknown>): boolean {
  return !!c.immigrationCourt || (Array.isArray(c.courtHearings) && c.courtHearings.length > 0) || !!c.noticeToAppearDate || !!c.judgeOutcome;
}

/** The box a refused day is said at, by the name the save's rules give it. */
const FIELD_OF: Record<string, string> = { asylum_judge_decision_date: "asylumJudgeDecisionDate", asylum_remand_date: "asylumRemandDate", notice_to_appear_date: "noticeToAppearDate", judge_outcome: "judgeOutcome" };

/** What's wrong with a draft, by box: a hearing with no day, or a day the case form would refuse too. */
export function courtDraftErrors(draft: Draft, c: CourtFacts, asylumClock: boolean, today: string, outcomes = false): Record<string, string> {
  const out: Record<string, string> = {};
  draft.hearings.forEach((h, i) => {
    if (!isValidISODate(h.date)) out[`courtHearings.${i}.date`] = "Pick the day of the hearing.";
  });
  if (asylumClock) {
    const facts = { i589FilingDate: c.i589FilingDate, asylumJudgeDecisionDate: draft.decided, asylumRemandDate: draft.remanded, courtHearings: draft.hearings };
    for (const p of asylumCourtProblems(facts, today)) out[FIELD_OF[p.field] ?? "immigrationCourt"] ??= p.message;
  }
  if (outcomes) {
    const facts = { noticeToAppearDate: draft.notice, judgeOutcome: draft.judged, asylumJudgeDecisionDate: draft.decided };
    for (const p of caseOutcomeProblems(facts, today)) out[FIELD_OF[p.field] ?? "immigrationCourt"] ??= p.message;
  }
  return out;
}

/**
 * The immigration court on the person's own case page: its card, or with none kept and `ask` the way to add one, each
 * opening the case form's own court fields in place. The case form itself is the case manager's, and an own case never
 * opens it.
 */
export function OwnCourt({
  caseData,
  ask,
  editing,
  onEditing,
}: {
  caseData: Record<string, unknown>;
  ask: boolean;
  editing: boolean;
  onEditing: (open: boolean) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const wasEditing = useRef(editing);
  // Opened or closed, the keyboard follows: into the fields, then back to the card they came from.
  useEffect(() => {
    if (wasEditing.current === editing) return;
    wasEditing.current = editing;
    box.current?.focus();
    if (editing) box.current?.scrollIntoView({ block: "nearest" });
  }, [editing]);

  const kept = hasCourt(caseData);
  if (!HEARING_DATES_OPEN || typeof caseData._id !== "string" || (!kept && !ask && !editing)) return null;
  return (
    <div ref={box} tabIndex={-1} className="focus:outline-none">
      {editing ? (
        <CourtEditor caseId={caseData._id as Id<"cases">} c={caseData as CourtFacts} onDone={() => onEditing(false)} />
      ) : kept ? (
        <CourtHearingsCard caseData={caseData as unknown as CaseDetailData} onEdit={() => onEditing(true)} />
      ) : (
        <p className="text-base">
          In immigration court?{" "}
          <button type="button" onClick={() => onEditing(true)} className="link inline-flex min-h-11 items-center gap-1 font-semibold">
            <PlusIcon className="size-4" weight="bold" aria-hidden="true" /> Add the court and hearings
          </button>
        </p>
      )}
    </div>
  );
}

function CourtEditor({ caseId, c, onDone }: { caseId: Id<"cases">; c: CourtFacts; onDone: () => void }) {
  const update = useMutation(api.cases.update);
  // Only an asylum case keeps how each hearing ended, the judge's decision and a remand (convex/lib/asylumCourt.ts).
  const asylumClock = useAsylumCourtClockOpen() && c.caseBasis === "asylum";
  const outcomes = useCaseOutcomesOpen();
  const today = easternDay();
  const noteId = useId();
  const [draft, setDraft] = useState<Draft>({
    court: c.immigrationCourt,
    hearings: c.courtHearings ?? [],
    decided: c.asylumJudgeDecisionDate,
    remanded: c.asylumRemandDate,
    notice: c.noticeToAppearDate,
    judged: c.judgeOutcome,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const change = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setErrors({});
    setNote(null);
  };

  const submit = async () => {
    const found = courtDraftErrors(draft, c, asylumClock, today, outcomes);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      setNote("Check the days marked above.");
      return;
    }
    setBusy(true);
    try {
      await update({
        id: caseId,
        immigrationCourt: draft.court ?? null,
        courtHearings: draft.hearings,
        ...(asylumClock ? { asylumJudgeDecisionDate: draft.decided ?? null, asylumRemandDate: draft.remanded ?? null } : {}),
        ...(outcomes ? { asylumJudgeDecisionDate: draft.decided ?? null, noticeToAppearDate: draft.notice ?? null, judgeOutcome: draft.judged ?? null } : {}),
      });
      toast.success("Saved.");
      onDone();
    } catch (e) {
      setNote(plainError(e, "That couldn't be saved just now. Try again in a minute."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      aria-label="Immigration court and hearings"
      aria-describedby={noteId}
      noValidate
      className="border-2 border-foreground bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <CourtHearingsField
        startOpen
        court={draft.court}
        hearings={draft.hearings}
        errors={errors}
        onCourtChange={(court) => change({ court })}
        onHearingsChange={(hearings) => change({ hearings })}
        clock={
          asylumClock
            ? {
                today,
                decided: draft.decided,
                remanded: draft.remanded,
                onDayChange: (field, day) => change(field === "asylumRemandDate" ? { remanded: day } : { decided: day }),
              }
            : undefined
        }
        outcome={
          outcomes
            ? {
                today,
                notice: draft.notice,
                decided: draft.decided,
                judged: draft.judged,
                onChange: (field, value) => change(field === "noticeToAppearDate" ? { notice: value } : field === "judgeOutcome" ? { judged: value } : { decided: value }),
              }
            : undefined
        }
      />{" "}
      <p id={noteId} role="status" className={note ? "mt-3 text-sm font-semibold text-data-warn-ink" : "sr-only"}>
        {note ? <KeepWhole>{note}</KeepWhole> : ""}
      </p>{" "}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" loading={busy} className="min-h-11">
          Save
        </Button>{" "}
        <Button type="button" variant="ghost" size="sm" className="min-h-11" disabled={busy} onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
