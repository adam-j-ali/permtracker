"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { useFirstQuery } from "@/components/app/FirstReads";
import { api } from "@convex/_generated/api";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { useAuthContext } from "@/lib/contexts/AuthContext";
import { OWN_KIND_COLORS, STAGE_VISUALS, WORK_VISA_COLORS } from "@/components/status/stage-visuals";
import { cn } from "@/lib/utils";
import { ChartTips } from "@/components/data/ChartTips";
import { WidgetHeader, WidgetLink } from "./widget-primitives";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * The account's cases by stage: one bar of the open ones in the road's order, each part as wide as its share and opening
 * those cases, then every stage with its count. The I-485 and consulate counts join once a case reaches them; Complete
 * counts the cases whose green card arrived. Complete, closed and duplicates stay out of the bar, so years of finished
 * cases never squeeze the work in hand.
 */

interface Cell {
  key: string;
  label: string;
  /** The end of the label that mustn't split at its hyphen, for a name the site's own list leaves out. */
  tail?: string;
  /** The part's fill, and the ink that reads on it. */
  dot: string;
  onDot: string;
  count: number;
  note?: string;
  href: string;
  /** In the bar: a case still under way. */
  open?: boolean;
}

/** "12 open. The biggest group is ETA 9089, with 4.": where the work is, in one line. */
function stagesAnswer(open: readonly Cell[]): string | null {
  const total = open.reduce((n, c) => n + c.count, 0);
  const held = open.filter((c) => c.count > 0);
  if (total === 0) return null;
  if (held.length === 1) return `${total} open, ${total === 1 ? "in" : "all in"} ${held[0]!.label}.`;
  const most = Math.max(...held.map((c) => c.count));
  const top = held.filter((c) => c.count === most);
  if (top.length === held.length || top.length > 2) return `${total} open, across ${held.length} groups.`;
  return top.length === 1
    ? `${total} open. The biggest group is ${top[0]!.label}, with ${most}.`
    : `${total} open. The biggest groups are ${top[0]!.label} and ${top[1]!.label}, with ${most} each.`;
}

/** The open cases as one bar. A part is never too thin to press; its count sits on it, and the list below names it. */
function StageBar({ cells }: { cells: readonly Cell[] }) {
  return (
    <ChartTips label="Open cases by stage" className="p-3 sm:p-4">
      <div className="flex h-12 gap-0.5">
        {cells.map((c) => (
          <span
            key={c.key}
            data-tip={[c.label, `${c.count} ${c.count === 1 ? "case" : "cases"}`, c.note].filter(Boolean).join("\n")}
            data-href={c.href}
            data-open={c.label}
            className={cn(
              "flex min-w-6 basis-0 cursor-pointer items-center justify-center font-heading text-lg font-bold tabular-nums hover:brightness-110 data-[tip-active]:brightness-110 sm:min-w-11",
              c.dot,
              c.onDot,
            )}
            style={{ flexGrow: c.count }}
          >
            {c.count}
          </span>
        ))}
      </div>
    </ChartTips>
  );
}

/**
 * A stage's box: two across on a phone, three on a tablet, and on a computer every one in a single row up to six, then
 * two rows. A row that comes out short stretches to the edge, so none is left standing beside an empty box.
 */
const STAGE_BOX = "min-w-0 grow basis-1/2 sm:basis-1/3 lg:basis-[calc(100%/var(--across))]";

function acrossOf(boxes: number): CSSProperties {
  return { "--across": boxes <= 6 ? boxes : Math.ceil(boxes / 2) } as CSSProperties;
}

function StageList({ cells }: { cells: readonly Cell[] }) {
  return (
    // Each cell draws its own right and lower line, and the box hides the outermost.
    <ul className="flex flex-wrap overflow-hidden" style={acrossOf(cells.length)}>
      {cells.map((c) => (
        <li key={c.key} data-status={c.key} className={cn(STAGE_BOX, "-mb-px -mr-px border-b border-r border-border")}>
          <Link
            href={c.href}
            className="group flex h-full min-h-16 flex-col px-2.5 py-2.5 transition-colors min-[360px]:px-3 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-4"
          >
            <span className="flex items-center gap-1.5 min-[360px]:gap-2">
              <span aria-hidden="true" className={cn("size-3 shrink-0", c.dot)} />{" "}
              <span className="min-w-0 flex-1 text-sm font-semibold leading-tight min-[360px]:text-base">
                {c.tail ? (
                  <>
                    {keepWhole(c.label.slice(0, -c.tail.length))}
                    <span className="whitespace-nowrap">{c.tail}</span>
                  </>
                ) : (
                  keepWhole(c.label)
                )}
              </span>{" "}
              <span className={cn("font-heading text-xl font-bold leading-none tabular-nums group-hover:underline", c.count === 0 && "text-muted-foreground")}>{c.count}</span>
            </span>{" "}
            {c.note ? <span className="mt-1 text-sm leading-snug text-muted-foreground">{keepWhole(c.note)}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function SummaryTilesSkeleton() {
  return (
    <section aria-busy={true} aria-label="Cases by stage">
      <WidgetHeader title="Cases" />
      <Skeleton variant="line" className="h-6 w-full max-w-md" />
      <div className="mt-4 border-2 border-border bg-card">
        <div className="p-3 sm:p-4">
          <Skeleton variant="block" className="h-12" />
        </div>
        <div className="flex flex-wrap border-t-2 border-border" style={acrossOf(6)}>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className={cn(STAGE_BOX, "min-h-16 px-3 py-2.5 sm:px-4")}>
              <Skeleton variant="line" className="h-5 w-24" />
              <Skeleton variant="line" className="mt-2 h-4 w-20" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function SummaryTilesGridContent() {
  const { isSigningOut } = useAuthContext();
  const summary = useFirstQuery(api.dashboard.getSummary, isSigningOut ? "skip" : undefined);
  if (summary === undefined) return <SummaryTilesSkeleton />;
  // A server a release behind sends no I-130, I-485 or consulate counts: they read as none.
  const none = { count: 0, subtext: "" };
  const data = {
    ...summary,
    i130: summary.i130 || none,
    i485: summary.i485 || none,
    consular: summary.consular || none,
    workVisa: summary.workVisa || none,
    otherKinds: summary.otherKinds || none,
  };

  const total =
    data.pwd.count +
    data.recruitment.count +
    data.eta9089.count +
    data.i140.count +
    data.i130.count +
    data.i485.count +
    data.consular.count +
    data.complete.count +
    data.closed.count +
    data.workVisa.count +
    data.otherKinds.count;

  const stage = (key: "pwd" | "recruitment" | "eta9089" | "i140" | "i130" | "i485" | "consular"): Cell => ({
    key,
    label: STAGE_VISUALS[key].label,
    dot: STAGE_VISUALS[key].fill,
    onDot: STAGE_VISUALS[key].onFill,
    open: true,
    count: data[key].count,
    // A stage with no case has nothing to break down.
    note: (data[key].count > 0 && data[key].subtext) || undefined,
    href: `/cases?status=${key}`,
  });
  const cells: Cell[] = [
    stage("pwd"),
    stage("recruitment"),
    stage("eta9089"),
    stage("i140"),
    // A family case's I-130, and past the petition: each shown once a case is there, so an account that tracks only
    // PERM sees the row it always had.
    ...(data.i130.count > 0 ? [stage("i130")] : []),
    ...(data.i485.count > 0 ? [stage("i485")] : []),
    ...(data.consular.count > 0 ? [stage("consular")] : []),
    // H-1B and H-2 cases (convex/lib/perm/workVisa.ts): one tile, shown once a case of either is there.
    ...(data.workVisa.count > 0
      ? [
          {
            key: "workVisa",
            label: "H-1B and H-2",
            tail: "H-2",
            dot: WORK_VISA_COLORS.fill,
            onDot: WORK_VISA_COLORS.onFill,
            open: true,
            count: data.workVisa.count,
            note: data.workVisa.subtext || undefined,
            href: "/cases?kind=work-visa",
          },
        ]
      : []),
    // Cases with no I-485 (DACA, TPS, K-1 and the rest): one tile.
    ...(data.otherKinds.count > 0
      ? [{ key: "otherKinds", label: "Other cases", dot: OWN_KIND_COLORS.fill, onDot: OWN_KIND_COLORS.onFill, open: true, count: data.otherKinds.count, note: data.otherKinds.subtext || undefined, href: "/cases?kind=own-road" }]
      : []),
    {
      key: "complete",
      label: "Complete",
      dot: "bg-data-good",
      onDot: STAGE_VISUALS.complete.onFill,
      count: data.complete.count,
      note: data.complete.subtext || undefined,
      href: "/cases?status=complete",
    },
    {
      key: "closed",
      label: STAGE_VISUALS.closed.label,
      dot: STAGE_VISUALS.closed.fill,
      onDot: STAGE_VISUALS.closed.onFill,
      count: data.closed.count,
      note: data.closed.subtext || undefined,
      href: "/cases?status=closed",
    },
    ...(data.duplicates.count > 0
      ? [
          {
            key: "duplicates",
            label: "Duplicates",
            dot: "bg-data-warn",
            onDot: "text-foreground",
            count: data.duplicates.count,
            note: data.duplicates.subtext || undefined,
            href: "/cases?duplicates=true",
          },
        ]
      : []),
  ];

  const open = cells.filter((c) => c.open && c.count > 0);
  const answer = stagesAnswer(open);

  return (
    <section data-tour="summary-tiles" aria-labelledby="cases-title">
      <WidgetHeader id="cases-title" title="Cases" count={total} action={<WidgetLink href="/cases">All cases</WidgetLink>} />
      {answer ? <p className="text-pretty text-base">{keepWhole(answer)}</p> : null}{" "}
      <div className={cn("border-2 border-border bg-card", answer && "mt-4")}>
        {open.length > 0 ? <StageBar cells={open} /> : null}
        <div className={cn(open.length > 0 && "border-t-2 border-border")}>
          <StageList cells={cells} />
        </div>
      </div>
    </section>
  );
}

/** Wrapped so a failed query shows the error state instead of the page. */
export default function SummaryTilesGrid() {
  return (
    <ErrorBoundary>
      <SummaryTilesGridContent />
    </ErrorBoundary>
  );
}
