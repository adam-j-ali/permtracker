"use client";

import { useId, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ArrowSquareOutIcon, IdentificationCardIcon } from "@phosphor-icons/react";

import { VisaStatusHeading, VisaStatusIcon, VisaStatusMeaning, VisaStatusTiles } from "@/components/consular/VisaStatusParts";
import { VISA_TONE_GROUND } from "@/components/consular/visaStatusLook";
import { DateInput } from "@/components/forms/DateInput";
import { Button, buttonVariants } from "@/components/ui/button";
import { keepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { handleOperationError } from "@/lib/errors";
import { formatInt } from "@/lib/format";
import { toast } from "@/lib/toast";
import { STATE_STATUS_URL } from "@/lib/uscis/receipt";
import { cn } from "@/lib/utils";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { longDate, shortDate } from "@convex/lib/months";
import { daysBetween, easternDay } from "@convex/lib/time";
import { visaStatus, type VisaKind, type VisaStatusKey } from "@convex/lib/visaStatus";

/** The case's own date a status speaks to, asked for in words while the case doesn't have it. */
const DATE_TO_ADD: Partial<Record<VisaStatusKey, { field: string; text: string }>> = {
  ready: { field: "consularInterviewDate", text: "Once you have an interview day, add the day to this case's dates." },
  "administrative-processing": { field: "consularAdminProcessingDate", text: "Add the day of the 221(g) to this case's dates, and you'll see how long others waited." },
  refused: { field: "consularAdminProcessingDate", text: "For a 221(g), add the refusal day to this case's dates, and you'll see how long others waited." },
  issued: { field: "visaIssuedDate", text: "Add the day the visa was issued to this case's dates, and the next step opens." },
};

const ago = (n: number) => (n <= 0 ? "Today" : n === 1 ? "Yesterday" : `${formatInt(n)} days ago`);

/**
 * A case's visa status on State's page (CEAC), as whoever keeps the case last saw it: what it is, what it means, when it
 * was first and last seen, and every change before it. State asks for a picture code at each look, so the person looks and
 * says here what it showed (or the Chrome extension reads the page they're on). Draws nothing until the feature is open
 * (convex/visaStatus.ts).
 */
export function VisaStatusCard({ caseId, caseData, kind, className }: { caseId: Id<"cases">; caseData: Record<string, unknown>; kind: VisaKind; className?: string }) {
  const open = useQuery(api.visaStatus.isOpen, {}) === true;
  const row = useQuery(api.visaStatus.forCase, open ? { caseId } : "skip");
  const save = useMutation(api.visaStatus.save);
  const clear = useMutation(api.visaStatus.clear);
  const uid = useId();
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<VisaStatusKey | null>(null);
  const [statedOn, setStatedOn] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);

  // A case whose visa has come has nothing left to look up, unless it already keeps a status.
  if (!open || row === undefined || caseData.isSample === true || (!row && caseData.visaIssuedDate)) return null;

  const run = async (work: () => Promise<{ ok: boolean; message: string }>) => {
    setBusy(true);
    try {
      const done = await work();
      if (!done.ok) return void toast.error(done.message);
      toast.success(done.message);
      setPicking(false);
      setPicked(null);
      setStatedOn("");
      setRemoving(false);
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t save that. Try again." });
    } finally {
      setBusy(false);
    }
  };
  const keep = (status: VisaStatusKey, day?: string) => run(() => save({ caseId, kind, status, ...(day ? { statedOn: day } : {}) }));

  const today = easternDay();
  const now = row?.status as VisaStatusKey | undefined;
  const label = visaStatus(now)?.label;
  const still = row ? daysBetween(row.changedOn, today) : 0;
  const lookedAgo = row ? daysBetween(row.checkedOn, today) : 0;
  const ask = now ? DATE_TO_ADD[now] : undefined;
  const asks = ask && !caseData[ask.field] ? ask.text : null;
  const earlier = row ? [...row.history].reverse() : [];

  return (
    <section aria-label="Your visa status" data-private className={cn("detail-card @container", className)}>
      <div className="detail-card-head ch-consular">
        <h2 className="flex items-center gap-1.5">
          <IdentificationCardIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Visa status (CEAC)
        </h2>{" "}
        <a href={STATE_STATUS_URL} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold">
          State&apos;s page <ArrowSquareOutIcon weight="bold" aria-hidden="true" className="size-4" />
        </a>
      </div>
      {row && now ? (
        <>
          <VisaStatusHeading status={now} />
          <dl className="grid grid-cols-1 border-b-2 border-foreground @xs:grid-cols-2 [&>*]:min-w-0">
            <div className="px-4 py-3 sm:px-5">
              <dt className="text-sm text-muted-foreground">You first saw this status</dt>{" "}
              <dd className="font-heading text-xl font-bold tabular-nums">{ago(still)}</dd>{" "}
              <dd className="text-sm">{longDate(row.changedOn)}</dd>
            </div>{" "}
            <div className="border-t border-border px-4 py-3 @xs:border-t-0 @xs:border-l sm:px-5">
              <dt className="text-sm text-muted-foreground">Last look</dt>{" "}
              <dd className="font-heading text-xl font-bold tabular-nums">{ago(lookedAgo)}</dd>{" "}
              <dd className="text-sm">{longDate(row.checkedOn)}</dd>
            </div>{" "}
            {row.statedOn ? (
              <div className="border-t border-border px-4 py-3 text-sm @xs:col-span-2 sm:px-5">
                <dt className="inline text-muted-foreground">State last updated the status</dt> <dd className="inline font-semibold">{longDate(row.statedOn)}</dd>
              </div>
            ) : null}
          </dl>
        </>
      ) : null}
      {/* On a wide card the statuses seen before sit beside the answer. */}
      <div className={cn("gap-8 space-y-4 p-4 text-base leading-relaxed sm:p-5", earlier.length > 1 && "@2xl:grid @2xl:grid-cols-[1.5fr_1fr] @2xl:space-y-0 [&>*]:min-w-0")}>
        <div className="space-y-4">
        {row && now && !picking ? (
          <>
            <VisaStatusMeaning status={now} kind={row.kind} /> {asks ? <p>{keepWhole(asks)}</p> : null}{" "}
            <div className="flex flex-wrap gap-3">
              <Button type="button" className="min-h-11" disabled={busy} onClick={() => setPicking(true)}>
                The status changed
              </Button>{" "}
              {lookedAgo > 0 && !visaStatus(now)?.final ? (
                <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => void keep(now)}>
                  {`Looked today, still ${label}`}
                </Button>
              ) : null}
            </div>
          </>
        ) : (
          <>
            <p>
              {row
                ? "Pick what State's page shows now."
                : keepWhole("Look at State's page, then pick the status shown there. This case saves the status, says what the words mean and what to do, and keeps every change.")}
            </p>{" "}
            <a href={STATE_STATUS_URL} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline" })}>
              Look at State&apos;s page <ArrowSquareOutIcon weight="bold" aria-hidden="true" className="size-4" />
            </a>{" "}
            <VisaStatusTiles kind={kind} value={picked} onPick={setPicked} className="@2xl:grid-cols-3" />{" "}
            {picked ? (
              <div className="space-y-3 border-2 border-border bg-tint p-4">
                <Label htmlFor={`${uid}-stated`}>&ldquo;Case last updated&rdquo; on State&apos;s page (optional)</Label>{" "}
                <DateInput id={`${uid}-stated`} value={statedOn} maxDate={today} onChange={(e) => setStatedOn(e.target.value)} />{" "}
                <Button type="button" className="min-h-11" disabled={busy} onClick={() => void keep(picked, statedOn)}>
                  {busy ? "Saving…" : `Save ${visaStatus(picked)?.label}`}
                </Button>
              </div>
            ) : null}{" "}
            {row ? (
              <Button type="button" variant="ghost" className="min-h-11" onClick={() => { setPicking(false); setPicked(null); }}>
                Go back
              </Button>
            ) : null}
          </>
        )}{" "}
        {row && !picking ? (
          removing ? (
            <p className="flex flex-wrap items-center gap-3">
              Delete this status and the history?{" "}
              <Button
                type="button"
                variant="destructive"
                className="min-h-11"
                disabled={busy}
                onClick={() => void run(async () => { await clear({ caseId }); return { ok: true, message: "Deleted." }; })}
              >
                Delete
              </Button>{" "}
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setRemoving(false)}>
                Keep this status
              </Button>
            </p>
          ) : (
            <button type="button" className="link inline-flex min-h-11 items-center text-sm" onClick={() => setRemoving(true)}>
              Delete this status
            </button>
          )
        ) : null}
        </div>{" "}
        {earlier.length > 1 ? (
          <div>
            <h3 className="font-heading text-lg font-bold">Every status you&apos;ve seen</h3>{" "}
            <ol className="mt-3 border-l-2 border-foreground">
              {earlier.map((l) => {
                const s = visaStatus(l.status);
                return (
                  <li key={`${l.checkedOn}-${l.status}`} className="relative flex items-center gap-3 py-2 pl-4">
                    <span aria-hidden="true" className="absolute -left-[5px] size-2 bg-foreground" />{" "}
                    <span className={cn("flex size-9 shrink-0 items-center justify-center border-2 border-foreground", s && VISA_TONE_GROUND[s.tone])}>
                      <VisaStatusIcon status={l.status as VisaStatusKey} className="size-5" />
                    </span>{" "}
                    <span className="min-w-0">
                      <span className="font-semibold">{s?.label}</span>{" "}
                      <span className="block text-sm text-muted-foreground">{`Seen ${shortDate(l.checkedOn)}${l.statedOn ? `, updated ${shortDate(l.statedOn)}` : ""}`}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : null}
      </div>
    </section>
  );
}
