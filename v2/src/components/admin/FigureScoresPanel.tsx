"use client";

import { useAction } from "convex/react";
import { useEffect, useState } from "react";

import {
  scoreGroups,
  scoreLines,
  scoreSummary,
  waitLines,
  type FigureScoreRow,
  type FigureWaitRow,
  type ScoreGroup,
  type ScoreLine,
  type ScoreStatus,
  type WaitLine,
} from "@/lib/figureScores";
import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";
import { api } from "@convex/_generated/api";
import { longDate } from "@convex/lib/months";
import { FoldCaret } from "@/components/data/Fold";
import { MoreText } from "@/components/data/MoreText";
import { CARD_TITLE } from "@/lib/pageTitle";

const num = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });

/** Each status in words and in the one status colour code (green good, red off, yellow a check, grey a reading). */
const STATUS: Record<ScoreStatus, { label: string; chip: string; dot: string }> = {
  inside: { label: "Inside tolerance", chip: "border-data-good-ink text-data-good-ink", dot: "bg-data-good" },
  outside: { label: "Outside tolerance", chip: "border-data-bad-ink text-data-bad-ink", dot: "bg-data-bad" },
  check: { label: "Needs a check", chip: "border-data-warn-ink text-data-warn-ink", dot: "bg-data-warn" },
  context: { label: "Wider by design", chip: "border-border text-soft", dot: "bg-muted-foreground" },
  coverage: { label: "Coverage", chip: "border-border text-soft", dot: "bg-muted-foreground" },
};

function StatusChip({ status, covers, nearlyAll }: { status: ScoreStatus; covers: number | null; nearlyAll: boolean }) {
  const s = STATUS[status];
  const label =
    status !== "coverage" ? s.label : nearlyAll ? "Covers nearly all" : covers !== null ? `Covers ${Math.round(covers * 100)}%` : s.label;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 border-2 px-2 py-0.5 text-sm font-semibold", s.chip)}>
      <span aria-hidden="true" className={cn("size-2.5", s.dot)} />
      {label}
    </span>
  );
}

/** Ours and the agency's figure as two bars on one scale, the numbers beside them. */
function Bars({ line }: { line: ScoreLine }) {
  const max = Math.max(line.ours, line.theirs, 1);
  const unit = line.unit === "percent" ? "%" : "";
  return (
    <div className="mt-2 space-y-1.5" aria-hidden="true">
      {[
        { who: "Ours", value: line.ours, bar: "bg-chart-blue" },
        { who: line.agency, value: line.theirs, bar: "border-2 border-foreground bg-transparent" },
      ].map((b) => (
        <div key={b.who} className="grid grid-cols-[3.5rem_1fr_auto] items-center gap-2 text-sm">
          <span className="text-soft">{b.who}</span>{" "}
          <span className="block h-3 bg-tint">
            <span className={cn("block h-3", b.bar)} style={{ width: `${Math.max(2, (b.value / max) * 100)}%` }} />
          </span>{" "}
          <span className="font-mono tabular-nums">
            {num(b.value)}
            {unit}
          </span>
        </div>
      ))}
    </div>
  );
}

function Row({ line }: { line: ScoreLine }) {
  const unit = line.unit === "percent" ? "%" : "";
  const said =
    line.status === "coverage" || line.status === "check"
      ? `Ours ${num(line.ours)} of the ${line.agency} count, ${num(line.theirs)}.`
      : `Ours ${num(line.ours)}${unit}, the ${line.agency} figure ${num(line.theirs)}${unit}, ${line.gapText}.`;
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">{keepWhole(line.rowLabel)}</span>{" "}
        <StatusChip status={line.status} covers={line.covers} nearlyAll={line.nearlyAll} />
      </div>{" "}
      <Bars line={line} />
      <p className="sr-only">{said}</p>{" "}
      <p className="mt-1 text-sm text-soft">
        {line.status === "check"
          ? "Ours counts only part of the agency's figure, so it can't be above it: the sample's count for this form needs a look."
          : line.status === "coverage" && line.nearlyAll
            ? `The sample reads nearly every one: its newest 12 months together match the ${line.agency} count, and a single month can read above or below it.`
            : line.status === "coverage"
            ? `Ours is ${Math.round((line.covers ?? 0) * 100)}% of the ${line.agency} count.`
            : line.status === "context"
              ? "Counts more cases than the agency does, on purpose: shown beside the score."
              : `Gap ${line.gapText}; tolerance ${num(line.tolerance)} ${line.unit}.`}
        {line.noteRest ? <span className="block">{keepWhole(line.noteRest)}</span> : null}
      </p>
    </li>
  );
}

/** Lines a card shows before the rest fold: six a card made the phone page 18,000 px long. */
const SHOWN_LINES = 2;

/** A card's open lines and its folded ones: what's outside or needs a check is always open, then the newest. */
function openAndFolded(lines: ScoreLine[]): [ScoreLine[], ScoreLine[]] {
  const off = lines.filter((l) => l.status === "outside" || l.status === "check");
  const rest = lines.filter((l) => !off.includes(l));
  const room = Math.max(0, SHOWN_LINES - off.length);
  return [[...off, ...rest.slice(0, room)], rest.slice(room)];
}

function GroupCard({ group }: { group: ScoreGroup }) {
  const asOf = group.lines[0]?.asOf;
  const [open, folded] = openAndFolded(group.lines);
  return (
    <article className="object p-4" aria-labelledby={`fs-${group.key}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 id={`fs-${group.key}`} className="font-heading text-lg font-bold">
          {keepWhole(group.title)}
        </h3>{" "}
        <span className="text-sm text-soft">
          against {group.agency}
          {asOf ? `, as of ${longDate(asOf) ?? asOf}` : ""}
        </span>
      </div>{" "}
      {group.note ? <p className="mt-1 text-sm text-soft">{keepWhole(group.note)}</p> : null}{" "}
      <ul className="mt-1 divide-y-2 divide-border">
        {open.map((l) => (
          <Row key={l.key} line={l} />
        ))}
      </ul>{" "}
      {folded.length > 0 ? (
        <details className="group/fold border-t-2 border-border">
          <summary className="flex min-h-11 cursor-pointer items-center text-base font-semibold gap-1.5">
            {`${folded.length} more, none outside its tolerance`}
            {" "}
            <FoldCaret />
          </summary>{" "}
          <ul className="divide-y-2 divide-border">
            {folded.map((l) => (
              <Row key={l.key} line={l} />
            ))}
          </ul>
        </details>
      ) : null}
    </article>
  );
}

/** Our figures against the agency's own (DOL's or USCIS's): a summary, then one card per figure with each month or
 * scope as two bars and its standing in words, then the figures that can't score yet and why. */
export function FigureScoresPanel() {
  const load = useAction(api.adminFigureScores.get);
  const [lines, setLines] = useState<ScoreLine[] | null | "none">(null);
  const [waits, setWaits] = useState<WaitLine[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    load({})
      .then((r) => {
        setLines(r ? scoreLines(JSON.parse(r.json) as FigureScoreRow[]) : "none");
        setWaits(r && r.waits ? waitLines(JSON.parse(r.waits) as FigureWaitRow[]) : []);
      })
      .catch((e: unknown) => setFailed(e instanceof Error ? e.message : String(e)));
  }, [load]);
  return <FigureScoresView lines={lines} waits={waits} failed={failed} />;
}

/** The panel's drawing, given the lines it read (null while reading, "none" before the scorer's first run). */
export function FigureScoresView({ lines, waits, failed }: { lines: ScoreLine[] | null | "none"; waits: WaitLine[]; failed: string | null }) {
  const sum = Array.isArray(lines) ? scoreSummary(lines) : null;
  return (
    <section aria-labelledby="figure-scores-title">
      <h2 id="figure-scores-title" className={CARD_TITLE}>
        Our figures against the agency&apos;s own
      </h2>{" "}
      {failed ? (
        <p className="mt-3 text-base text-data-bad-ink">The scores couldn&apos;t be read: {failed}</p>
      ) : lines === null ? (
        <p className="mt-3 text-base text-muted-foreground">Reading the scores…</p>
      ) : lines === "none" || lines.length === 0 ? (
        <p className="mt-3 text-base text-muted-foreground">
          No scores yet. They appear after the server&apos;s daily job reads DOL&apos;s Selected Statistics.
        </p>
      ) : (
        <>
          {sum ? (
            <>
              <p className="mt-2 text-base">
                {sum.inside} of {sum.inside + sum.outside} scored figures are inside their tolerance
                {sum.outside > 0 ? `; ${sum.outside} outside, each explained in its card` : ""}
                {sum.check > 0 ? `; ${sum.check} ${sum.check === 1 ? "needs" : "need"} a check` : ""}.
                {sum.other > 0 ? ` ${sum.other} more show how much of the agency's count ours covers, or count wider on purpose.` : ""}
              </p>{" "}
              <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {([
                  ["inside", sum.inside],
                  ["outside", sum.outside],
                  ["check", sum.check],
                  ["coverage", sum.other],
                ] as const).map(([k, n]) => (
                  <li key={k} className="border-2 border-border bg-card p-3">
                    <span className="flex items-center gap-1.5 text-sm text-soft">
                      <span aria-hidden="true" className={cn("size-2.5", STATUS[k].dot)} />
                      {k === "coverage" ? "Coverage or context" : STATUS[k].label}
                    </span>{" "}
                    <span className="block font-mono text-2xl font-bold tabular-nums">{n}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}{" "}
          <div className="mt-5 grid grid-cols-1 gap-5 [&>*]:min-w-0 lg:grid-cols-2">
            {scoreGroups(lines).map((g) => (
              <GroupCard key={g.key} group={g} />
            ))}
          </div>
        </>
      )}{" "}
      {waits.length > 0 ? (
        <>
          <h3 className="mt-6 font-heading text-lg font-bold">Not scored yet</h3>{" "}
          {[...new Set(waits.map((w) => w.reason))].map((reason) => (
            <div key={reason} className="mt-2 max-w-3xl">
              <ul className="space-y-1 text-base font-semibold">
                {waits.filter((w) => w.reason === reason).map((w) => (
                  <li key={w.key}>{keepWhole(`${w.title} (${w.forms.join(", ")}), against ${w.agency}`)}</li>
                ))}
              </ul>{" "}
              <MoreText gist="Why not yet" className="mt-1">
                <p className="text-base text-soft">{reason}</p>
              </MoreText>
            </div>
          ))}
        </>
      ) : null}
    </section>
  );
}
