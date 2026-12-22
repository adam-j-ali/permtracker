"use client";

import { Fragment, useSyncExternalStore } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { MARK_CODES, type PackedCell, type PackedRival } from "@/lib/compare/markCodes";
import { cn } from "@/lib/utils";

import { MARK_WORD, MarkIcon } from "./marks";

/**
 * Every tracker against every question, as marks: the page's picture. A mark
 * is never colour alone: each has its own shape and its word for a screen
 * reader, and the key under the grid names all four. Hover, tap or the arrow
 * keys show what the mark rests on (`ChartTips`); the same evidence, with its
 * link, is in the list under the grid.
 *
 * A client part drawn from the packed trackers (src/lib/compare/packEvidence.ts) the evidence list reads too: drawn on
 * the server, its 675 cells went into the page twice, as HTML and again as the element tree, and /compare passed its
 * 1.5 MB budget (Dec 14 2026). The HTML it draws is the server's, cell for cell, so the grid is whole without
 * JavaScript. The marks point to the page's one sprite (MarkSprite). The tooltips' words are added in the
 * browser: they only show with JavaScript, and written into the HTML they were the evidence list a second time.
 */

const noSubscribe = () => () => {};

const markOf = (c: PackedCell | undefined) => MARK_CODES[c?.[0] ?? 3] ?? "unknown";

/** What a mark rests on, for its tooltip: the site and question, the mark's word, the note, its own words, a later day. */
function tipFor(name: string, label: string, c: PackedCell | undefined): string {
  const [, note, quote, , checked] = c ?? [3];
  return [`${name}: ${label}`, MARK_WORD[markOf(c)], note, quote ? `"${quote}"` : null, checked ? `Checked ${checked}` : null]
    .filter(Boolean)
    .join("\n");
}

/**
 * The columns' lists, in the order the trackers come: one header cell over each
 * run of trackers in the same list, and a heavy rule where a new list starts.
 */
function groupSpans(
  trackers: readonly PackedRival[],
  groups: readonly { key: string; label: string }[],
): { key: string; label: string; span: number }[] {
  const spans: { key: string; label: string; span: number }[] = [];
  for (const t of trackers) {
    const last = spans[spans.length - 1];
    if (last && last.key === t.group) last.span += 1;
    else spans.push({ key: t.group, label: groups.find((g) => g.key === t.group)?.label ?? t.group, span: 1 });
  }
  return spans;
}

export function TrackerMatrix({
  rows,
  trackers,
  groups,
}: {
  /** The questions' labels, in the cells' order (ROW_LABELS). */
  rows: readonly string[];
  /** Our own column first, then every other site's. */
  trackers: readonly PackedRival[];
  /** The lists' names (GROUPS). */
  groups: readonly { key: string; label: string }[];
}) {
  // False in the server's HTML and the first client render, true after: the tooltips join then.
  const live = useSyncExternalStore(noSubscribe, () => true, () => false);
  // The key names only the marks the grid uses.
  const used = new Set(trackers.flatMap((t) => rows.map((_, i) => markOf(t.cells[i]))));
  const spans = groupSpans(trackers, groups);
  /** The column that opens a list after the first gets the heavy rule. */
  const startsList = (i: number) => i > 0 && trackers[i]!.group !== trackers[i - 1]!.group;
  return (
    <figure>
      <ChartTips
        label="PERM trackers compared, question by question"
        scroll="scroll-box overflow-x-auto border-2 border-foreground bg-card"
      >
        {/* Wide enough for every site's column to hold its name on two lines; past
            the screen the grid scrolls in its own box, the question column held. */}
        {/* A cell's own look is `.tm-grid` (globals.css): several hundred of them, and a class string on each part
            of each was a fair share of the page. */}
        <table className="tm-grid w-full border-collapse text-left" style={{ minWidth: `${10 + trackers.length * 4.5}rem` }}>
          <caption className="sr-only">
            What each PERM tracker offers, read on each site&apos;s own pages{" "}
          </caption>
          <thead>
            {spans.length > 1 ? (
              <tr className="border-b border-border">
                <td className="sticky left-0 z-10 bg-card" />
                {spans.map((g, i) => (
                  <th
                    key={g.key}
                    scope="colgroup"
                    colSpan={g.span}
                    className={cn("px-3 pb-1 pt-3 text-left text-sm font-semibold text-soft", i > 0 && "border-l-2 border-foreground")}
                  >
                    {keepWhole(g.label)}{" "}
                  </th>
                ))}
              </tr>
            ) : null}
            <tr className="border-b-2 border-foreground">
              <th scope="col" className="sticky left-0 z-10 bg-card p-3 text-sm font-semibold text-soft">
                {/* A block of fixed width holds the question column open: with eleven sites
                    the table's own sizing squeezed every question onto three or four lines. */}
                <span className="block w-[7.5rem] sm:w-[11.5rem]">Question{" "}</span>
              </th>
              {trackers.map((t, i) => (
                <th
                  key={t.slug}
                  scope="col"
                  className={cn(
                    "p-3 text-center align-bottom text-sm font-bold leading-tight",
                    i === 0 && "bg-primary text-primary-foreground",
                    startsList(i) && "border-l-2 border-foreground",
                  )}
                >
                  {t.name}{" "}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((label, r) => (
              <tr key={label} className="border-b border-border last:border-b-0">
                <th scope="row" className="sticky left-0 z-10 bg-card p-2.5 text-sm font-semibold leading-snug sm:p-3">
                  {/* A form code never breaks at its hyphen ("H-" then "2B"). */}
                  <KeepWhole>{label}</KeepWhole>{" "}
                </th>
                {trackers.map((t, i) => {
                  const c = t.cells[r];
                  const mark = markOf(c);
                  return (
                    <td key={t.slug} className={cn(i === 0 && "bg-tint", startsList(i) && "border-l-2 border-foreground") || undefined}>
                      <span data-tip={live ? tipFor(t.name, label, c) : undefined}>
                        <MarkIcon mark={mark} />
                        <span className="sr-only">{MARK_WORD[mark]}{" "}</span>
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </ChartTips>{" "}
      <figcaption className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-soft">
        {(["yes", "partial", "no", "unknown"] as const).filter((m) => used.has(m)).map((m) => (
          <Fragment key={m}>
            <span className="inline-flex items-center gap-2">
              <MarkIcon mark={m} className="size-5" />
              {MARK_WORD[m]}
            </span>{" "}
          </Fragment>
        ))}
        <span className="sm:hidden">Swipe the grid to see all {trackers.length} sites. Tap a mark to see what it rests on.</span>{" "}
        <span className="hidden sm:inline">Point at or tap a mark to see what it rests on.</span>
      </figcaption>
    </figure>
  );
}
