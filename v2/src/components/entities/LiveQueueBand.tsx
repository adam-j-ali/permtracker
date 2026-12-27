import { Fragment } from "react";
import Link from "next/link";

import { RingChart, RingFigure, type RingPart } from "@/components/data/RingChart";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { statusMeaning } from "@/lib/caseStatusVocabulary";
import { caseStatusTint, prettyStatus, type CaseStatusTint } from "@/lib/statusTone";
import type { EntityPending } from "@/lib/db/entityDetail";
import { cn } from "@/lib/utils";
import { formatInt, formatShareOf } from "@/lib/format";
import { DAYS_PER_MONTH, MS_PER_DAY } from "@/lib/time";
import { FoldCaret } from "@/components/data/Fold";

/**
 * Each stage in the colour of what it means: the ordinary line yellow, held or diverted blue, an adverse one red. Two
 * stages can share a meaning, so the second takes the next free ground. The seventh and after are one part.
 */
const TINT_COLOR: Record<CaseStatusTint, string> = {
  wait: "var(--chart-yellow)",
  good: "var(--chart-green)",
  withdrawn: "var(--chart-purple)",
  bad: "var(--chart-red)",
  aside: "var(--chart-blue)",
  flat: "var(--chart-sage)",
};
const FREE = ["var(--chart-orange)", "var(--chart-sage)", "var(--chart-blue)", "var(--chart-yellow)", "var(--chart-purple)", "var(--chart-green)"];
const MOST_PARTS = 6;

function stageParts(stages: EntityPending["stages"], waiting: number): RingPart[] {
  const shown = stages.length > MOST_PARTS ? stages.slice(0, MOST_PARTS - 1) : stages;
  const used = new Set<string>();
  const parts: RingPart[] = shown.map((s) => {
    const own = TINT_COLOR[caseStatusTint(s.status)];
    const color = used.has(own) ? (FREE.find((c) => !used.has(c)) ?? own) : own;
    used.add(color);
    const meaning = statusMeaning(s.status);
    const share = formatShareOf(s.n, waiting);
    return {
      key: s.status,
      label: prettyStatus(s.status),
      value: s.n,
      color,
      tip: `${prettyStatus(s.status)}\n${formatInt(s.n)} waiting\n${share.charAt(0).toUpperCase()}${share.slice(1)} of the ${formatInt(waiting)} waiting${meaning ? `\n${meaning}` : ""}`,
    };
  });
  const rest = stages.slice(shown.length).reduce((n, s) => n + s.n, 0);
  return rest > 0 ? [...parts, { key: "rest", label: `${stages.length - shown.length} other stages`, value: rest, color: "var(--muted)", rest: true }] : parts;
}

/**
 * Where one sponsor's cases are standing in the queue TODAY.
 *
 * The rest of an entity page is history: every row in DOL's disclosure files
 * carries a decision date, so a case still waiting appears in none of those
 * counts. This module is the only thing on the site that can answer "how many
 * of their cases are in the queue right now, and where", because it reads the
 * live per-case mirror instead.
 *
 * ## Why this is a census and not a pipeline
 *
 * The obvious drawing is a funnel: analyst review, then RFI, then decision.
 * DOL's stages do not run in that order. A case can go to audit without an
 * RFI, an appeal re-enters after a decision, and "application on hold" is not
 * a step at all. Numbering them, or drawing arrows between them, would encode
 * a sequence that is not there. So the stages are a CENSUS - parts of one ring,
 * ordered by how many cases are standing in them - and the only ordering
 * claim the module makes is "biggest first", which is true.
 *
 * ## Why the two totals are not put side by side
 *
 * `pending` and the page's `filings` count come from different corpora with
 * different as-of dates, and a sponsor's pending count routinely exceeds its
 * lifetime filings because the mirror sees cases filed after the last
 * disclosure file was cut. Setting them in one row of stat cards would invite
 * a subtraction that means nothing. The mirror's own total (`tracked`) isn't
 * printed either (owner, Nov 1 2026: the reader came for what is waiting);
 * it only decides whether the card draws at all.
 */

/** Whole months between an ISO date and today, or null if unparseable. */
function monthsSince(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const then = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const now = Date.now();
  if (then > now) return null;
  return Math.floor((now - then) / (MS_PER_DAY * DAYS_PER_MONTH));
}

function longDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toLocaleDateString(
    "en-US",
    { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" },
  );
}

export function LiveQueueBand({
  pending,
  subject,
  asOf,
  className,
  compact = false,
}: {
  pending: EntityPending;
  /** What the page is about: "sponsor", "firm". */
  subject: string;
  /** As-of date of the live mirror, ISO. */
  asOf: string | null;
  className?: string;
  /** With nothing waiting, one plain line instead of the plate: a plate around one sentence is a box of nothing. */
  compact?: boolean;
}) {
  const { tracked, pending: waiting, stages, oldest } = pending;
  if (tracked <= 0) return null;
  if (compact && waiting <= 0) {
    return (
      <p className={cn("max-w-2xl text-base leading-relaxed text-soft", className)}>
        {`Nothing for this ${subject} is waiting on a decision: every case of theirs in DOL's live record is decided${asOf ? `, as of ${longDate(asOf)}` : ""}.`}
      </p>
    );
  }

  const parts = stageParts(stages, waiting);
  const months = oldest ? monthsSince(oldest) : null;

  return (
    <FigurePlate
      title="Waiting at DOL now"
      source={asOf ? `DOL's case-status service, as of ${longDate(asOf)}` : "DOL's case-status service"}
      className={className}
    >
      {waiting > 0 ? (
        <>
          {parts.length > 1 ? (
            <RingChart label={`Where those ${formatInt(waiting)} cases are standing`} shares className="max-w-2xl" parts={parts}>
              <RingFigure figure={formatInt(waiting)} words="waiting" />
            </RingChart>
          ) : (
            <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="font-heading text-5xl font-bold leading-none tabular-nums max-sm:text-[2.5rem]">{formatInt(waiting)}</span>{" "}
              <span className="text-base font-bold">{parts[0]?.label}</span>
            </p>
          )}{" "}
          {oldest ? (
            <p className="mt-5 text-base leading-relaxed text-soft">
              The oldest was filed <span className="font-bold">{longDate(oldest)}</span>
              {months != null && months >= 1 ? (
                <>
                  , {formatInt(months)} month{months === 1 ? "" : "s"} ago
                </>
              ) : null}
              .
            </p>
          ) : null}{" "}
          {/* What each stage means, folded: the ring and its counts are the answer, and the names are DOL's. */}
          {stages.some((s) => statusMeaning(s.status)) ? (
            <details className="group/fold mt-2 text-sm">
              <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-muted-foreground hover:text-foreground gap-1.5">
                What these stages mean <FoldCaret />
              </summary>
              <ul className="mt-1 space-y-2 leading-relaxed text-muted-foreground">
                {stages.map((s) => {
                  const meaning = statusMeaning(s.status);
                  return meaning ? (
                    <Fragment key={s.status}>
                      {" "}
                      <li>{`${prettyStatus(s.status)}: ${meaning}`}</li>
                    </Fragment>
                  ) : null;
                })}
              </ul>
            </details>
          ) : null}{" "}
          <p className="mt-5 border-t-2 border-border pt-4 text-sm leading-relaxed text-muted-foreground">
            Every case waits in DOL&apos;s one national line:{" "}
            <Link href="/perm-queue#wait" className="font-bold link">
              where DOL is working now
            </Link>
            .
          </p>
        </>
      ) : (
        <p className="max-w-2xl text-base leading-relaxed text-soft">
          Nothing for this {subject} is waiting on a decision: every case of theirs in DOL&apos;s live record is decided.
        </p>
      )}
    </FigurePlate>
  );
}
