"use client";

/**
 * Consulate reports from visitors (convex/consularReports.ts), newest first. Reports post at once and are
 * moderated after (owner, Nov 5 2026): Hide takes one off every public figure and keeps it here, Delete removes
 * it for good after a second press. The rows hold no name, case number, key or address: only what the report
 * says, so the panel shows all of it.
 */

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRef, useState } from "react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CANCELLED_BY,
  CATEGORY_LABEL,
  EXPEDITE_ANSWERS,
  HOLD_REASONS,
  OUTCOME_LABEL,
  REPORT_LINES,
  type ReportCategoryId,
  type ReportOutcomeId,
} from "@/lib/consularReport";
import { shortDate } from "@convex/lib/months";
import { PagedList } from "@/components/ui/paged-list";
import { keepRowFocus } from "@/components/ui/keep-row-focus";
import { useFocusNext } from "@/components/ui/use-focus-next";
import { SECTION_TITLE } from "@/lib/pageTitle";

export type ConsularReportsData = FunctionReturnType<typeof api.consularReports.listForAdmin>;
type Row = ConsularReportsData[number];

function when(ms: number): string {
  return new Date(ms).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  });
}

const labelOf = (list: readonly { id: string; label: string }[], id: string | null) => (id ? (list.find((x) => x.id === id)?.label ?? id) : null);

/** What a report says, one detail a phrase. */
function details(r: Row): string {
  const day = (iso: string | null) => (iso ? (shortDate(iso) ?? iso) : null);
  const hold = labelOf(HOLD_REASONS, r.holdReason);
  const who = labelOf(CANCELLED_BY, r.cancelledBy);
  const expedite = labelOf(EXPEDITE_ANSWERS, r.expediteAnswer);
  return [
    labelOf(REPORT_LINES, r.line),
    r.mode === "dropbox" ? "drop box" : null,
    r.nvcCompleteMonth ? `NVC complete ${r.nvcCompleteMonth}` : null,
    r.scheduledOn ? `letter ${day(r.scheduledOn)}` : null,
    r.interviewOn ? `${r.mode === "dropbox" ? "dropped off" : "interview"} ${day(r.interviewOn)}` : null,
    r.approvedOn ? `approved ${day(r.approvedOn)}` : null,
    r.resolvedOn ? `${r.outcome === "221g" ? "cleared" : r.outcome === "passport-returned" ? "passport back" : "issued"} ${day(r.resolvedOn)}` : null,
    r.refusalGround ? `ground ${r.refusalGround}` : null,
    r.slipColor ? `${r.slipColor} slip` : null,
    r.askedToEmailDocs ? `asked to email documents: ${r.askedToEmailDocs}` : null,
    hold ? `221(g): ${hold.toLowerCase()}` : null,
    who ? `cancelled or moved by: ${who.toLowerCase()}` : null,
    r.petitionFiledOn ? `I-129F filed ${day(r.petitionFiledOn)}` : null,
    r.petitionApprovedOn ? `I-129F approved ${day(r.petitionApprovedOn)}` : null,
    r.slotSeenOn ? `open slot seen ${day(r.slotSeenOn)}` : null,
    r.expediteAskedOn ? `expedite asked ${day(r.expediteAskedOn)}${expedite ? `: ${expedite.toLowerCase()}` : ""}` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

function ReportItem({ r }: { r: Row }) {
  const setHidden = useMutation(api.consularReports.setHiddenForAdmin);
  const remove = useMutation(api.consularReports.deleteForAdmin);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const focusNext = useFocusNext();
  const deleteRef = useRef<HTMLButtonElement>(null);

  async function del(id: Id<"consularReports">, pressed: HTMLElement) {
    if (!sure) {
      setSure(true);
      return;
    }
    const back = keepRowFocus(pressed);
    setBusy(true);
    setFailed(null);
    try {
      await remove({ id });
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "That didn't go through.");
      setSure(false);
    } finally {
      setBusy(false);
    }
    back();
  }

  async function toggle(id: Id<"consularReports">, hidden: boolean) {
    setBusy(true);
    setFailed(null);
    try {
      await setHidden({ id, hidden });
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "That didn't go through.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li data-row={r.id} className="border-2 border-border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-heading text-lg font-bold">
          {r.post}: {CATEGORY_LABEL[r.category as ReportCategoryId] ?? r.category},{" "}
          {(OUTCOME_LABEL[r.outcome as ReportOutcomeId] ?? r.outcome).toLowerCase()}
        </span>{" "}
        <span className="text-sm text-muted-foreground">
          Saved {when(r.createdAt)}
          {r.updatedAt > r.createdAt ? `, changed ${when(r.updatedAt)}` : ""}
        </span>
      </div>{" "}
      {details(r) ? <p className="mt-2 text-sm">{details(r)}</p> : null}{" "}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {r.unchecked ? <span className="text-sm">Sent without the check that it&apos;s a person</span> : null}{" "}
        {r.hidden ? <span className="text-sm font-bold">Hidden from every figure</span> : null}{" "}
        <Button type="button" variant="outline" size="sm" loading={busy} onClick={() => toggle(r.id, !r.hidden)}>
          {r.hidden ? "Show again" : "Hide"}
        </Button>{" "}
        <Button ref={deleteRef} type="button" data-act="delete" variant={sure ? "destructive" : "ghost"} size="sm" disabled={busy} onClick={(e) => del(r.id, e.currentTarget)}>
          {sure ? "Delete for good" : "Delete"}
        </Button>
        {sure && !busy ? (
          <>
            {" "}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                focusNext(() => deleteRef.current);
                setSure(false);
              }}
            >
              Keep it
            </Button>
          </>
        ) : null}
        {failed ? (
          <span role="alert" className="text-sm">
            {" "}
            {failed}
          </span>
        ) : null}
      </div>
    </li>
  );
}

export function ConsularReportsPanel({ data }: { data: ConsularReportsData | undefined }) {
  return (
    <section aria-labelledby="consular-reports-h" data-rows="">
      <h2 id="consular-reports-h" data-rows-heading="" tabIndex={-1} className={SECTION_TITLE}>
        Consulate reports
      </h2>{" "}
      <p className="mt-1 max-w-3xl text-base text-muted-foreground">
        What visitors reported about their visa appointments, newest first. Reports show on the site at once. Hide takes
        one off every figure and keeps it here. Delete removes it for good.
      </p>
      {data === undefined ? (
        <Skeleton className="mt-4 h-32 w-full" />
      ) : data.length === 0 ? (
        <p className="mt-4 text-base">No consulate reports yet.</p>
      ) : (
        <PagedList as="ol" listClassName="mt-4 space-y-3" items={data} noun="reports" label="Consulate reports" render={(r) => (
            <ReportItem key={r.id} r={r} />
          )} />
      )}
    </section>
  );
}
