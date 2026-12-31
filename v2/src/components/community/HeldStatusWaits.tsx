"use client";

import { BarRows } from "@/components/data/BarRows";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PhonePart } from "@/components/ui/phone-part";
import { SpanBoxes } from "@/components/ui/time-frame";
import { useStoredFrame } from "@/components/community/useStoredFrame";
import { HELD_STATUSES } from "@/lib/communityTimeline";
import { formatInt, formatShareOf } from "@/lib/format";
import { typicalWords } from "@/lib/stepTimes";
import { averageWords, type HeldStatusRow, type ReportedSummary } from "@/lib/reportedSummary";
import { timeFrameWords } from "@/lib/timeFrame";

/**
 * The I-485's wait, and how many had a request for evidence, by the status people held while they waited: totals from the
 * build (scripts/lib_reported_summary.py held_status_view), each over five people or more. The largest group comes first,
 * since it's the one the others are read against. The wait takes a time frame; the requests for evidence are over
 * everyone. Draws nothing until a group has a figure in some time frame.
 */
export function HeldStatusWaits({ rows, frames, shareHref = "#share" }: { rows: ReportedSummary["heldStatuses"]; frames?: ReportedSummary["heldStatusFrames"]; shareHref?: string }) {
  const frame = useStoredFrame();
  const name = (id: string) => HELD_STATUSES.find((s) => s.id === id)?.label;
  const named = (list: readonly HeldStatusRow[]) => list.flatMap((r) => (name(r.id) ? [{ ...r, label: name(r.id)! }] : []));
  const timed = (list: readonly HeldStatusRow[]) => named(list).flatMap((r) => (r.median !== null && r.n !== null ? [{ ...r, median: r.median, n: r.n }] : []));
  const known = named(rows ?? []);
  const waits = timed(frame.of(rows ?? [], frames) ?? []).sort((a, b) => b.n - a.n);
  const anyWait = [rows ?? [], ...Object.values(frames ?? {})].some((list) => timed(list).length > 0);
  const rfes = known.flatMap((r) => (r.asked !== null && r.rfes !== null ? [{ ...r, asked: r.asked, rfes: r.rfes }] : [])).sort((a, b) => b.asked - a.asked);
  if (!anyWait && rfes.length === 0) return null;
  const most = waits[0];
  return (
    <PhonePart
      title="The wait by the status people held"
      line={most ? `${most.label}: half of those approved waited ${formatInt(most.median)} days or less from filing the I-485.` : "Requests for evidence, by status."}
      row
      shutOn="both"
    >
      {anyWait ? (
        <>
          <p className="mt-2 max-w-2xl text-base text-muted-foreground">
            <KeepWhole>
              {`Employment-based I-485s approved ${timeFrameWords(frame.time)}, from filing to the green card, by the status people say they held while they waited. The groups differ in category, country and office too, so a gap isn't the status's doing alone.`}
            </KeepWhole>
          </p>{" "}
          {/* A build older than the frames stores the standing figure alone, so there's nothing to pick. */}
          {frames ? (
            <div className="mt-3">
              <SpanBoxes value={frame.time} onChange={frame.setTime} />
            </div>
          ) : null}{" "}
          {waits.length === 0 ? <p className="mt-4 text-base text-muted-foreground">{"Too few reports in that time for a figure."}</p> : null}{" "}
          <div className="mt-5 max-w-3xl">
            {waits.length > 0 ? <BarRows
              inline
              label="Median days from the I-485's filing to the green card, by status held"
              rows={waits.map((r) => ({
                key: r.id,
                label: r.label,
                sub: [`${formatInt(r.n)} people, ${typicalWords(r.p25 ?? r.median, r.p75 ?? r.median)}`, averageWords(r)].filter(Boolean).join(", "),
                value: r.median,
                text: `${formatInt(r.median)} days`,
                tone: "blue" as const,
              }))}
            /> : null}
          </div>
        </>
      ) : null}{" "}
      {rfes.length > 0 ? (
        <div className="mt-6 max-w-3xl">
          <h3 className="font-heading text-lg font-bold">Had a request for evidence</h3>{" "}
          <p className="mt-1 text-base text-muted-foreground">
            <KeepWhole>
              Of the people who shared a timeline here and have a decision on the I-140 or the I-485. Someone who got one is
              likelier to say so, so compare the groups with each other.
            </KeepWhole>
          </p>{" "}
          <div className="mt-4">
            <BarRows
              inline
              max={100}
              label="Share who had a request for evidence, by status held"
              rows={rfes.map((r) => ({
                key: r.id,
                label: r.label,
                sub: `${formatInt(r.rfes)} of ${formatInt(r.asked)} people`,
                value: (r.rfes / r.asked) * 100,
                text: formatShareOf(r.rfes, r.asked),
                tone: "yellow" as const,
              }))}
            />
          </div>
        </div>
      ) : null}{" "}
      <p className="mt-4 text-base">
        <a href={shareHref} className="link font-bold">
          Add the status you hold
        </a>{" "}
        to your timeline. It counts only in totals like these.
      </p>
    </PhonePart>
  );
}
