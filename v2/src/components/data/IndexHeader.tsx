import { IntentLink } from "@/components/ui/intent-link";
import { Fragment, type ReactNode } from "react";

import { sparkInk } from "@/lib/figureTrend";
import { cn } from "@/lib/utils";
import { UniversalCaseBox } from "@/components/search/UniversalCaseBox";
import { BOX_BUTTON, BOX_FIELD, BOX_INPUT, BOX_ROW } from "@/components/search/boxStyle";
import { RecentSearchesField } from "@/components/search/RecentSearches";
import { FinderDock, FinderDockPanel } from "@/components/tools/FinderDock";
import { Figure, FigureRow, type FigureTrend } from "@/components/data/FigureRow";
import { Spark, SplitBar, type SplitPart } from "@/components/data/FigureVisual";
import type { FigureKind } from "@/lib/sourceKind";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import type { BoldPictureName } from "@/lib/boldPictures";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";

/**
 * The top of a list page: what the list is, its headline figures, and the
 * box that filters it beside them.
 *
 * Most people who open a list of sponsors, firms or jobs came to find one of
 * them, and the search used to sit thousands of pixels down, inside the
 * table's filters. The box here submits to the table's own anchor with `?q=`,
 * which the table reads on load (`queryFromUrl`), so the answer opens already
 * filtered with no script of its own.
 */

export interface IndexFigure {
  label: string;
  value: string;
  /** The kind of source the figure comes from (src/lib/sourceKind.ts). */
  kind: FigureKind;
  href?: string;
  note?: string;
  /** How the figure moved, drawn as the cards' chip. */
  trend?: FigureTrend;
  /** The figure over time, oldest first: drawn as a spark line once it has three points. */
  spark?: readonly number[];
  /** What each point of the line says when it's read, one per point. */
  sparkTips?: readonly string[];
  /** The figure as a share of something: drawn as a split bar, with the sentence that says it. */
  split?: { parts: readonly SplitPart[]; label: string };
}

/**
 * A list page's overview: its summary figures as the site's figure cards, in one even row, each with its small
 * picture where it has one. Its own part, so a page whose search is the list's own form can draw it between that
 * form and the list.
 */
export function IndexFigures({ figures, className }: { figures: IndexFigure[]; className?: string }) {
  if (figures.length === 0) return null;
  return (
    <FigureRow className={className}>
      {figures.map((f) => (
        <Figure
          key={f.label}
          label={f.label}
          value={
            f.href ? (
              <IntentLink href={f.href} className="link -my-2.5 inline-flex min-h-11 items-center">
                {f.value}
              </IntentLink>
            ) : (
              f.value
            )
          }
          visual={
            // Two points are only the change the chip already says.
            f.spark && f.spark.length > 2 ? (
              <Spark values={f.spark} label={`${f.label}, over time`} tips={f.sparkTips} className={sparkInk()} />
            ) : f.split ? (
              <SplitBar parts={f.split.parts} label={f.split.label} />
            ) : undefined
          }
          kind={f.kind}
          trend={f.trend}
          note={f.note}
        />
      ))}
    </FigureRow>
  );
}

export function IndexHeader({
  title,
  lede,
  figures = [],
  aside,
  className,
  ledeAnswers = false,
  picture,
}: {
  title: string;
  /** The page's own picture, beside the title. */
  picture?: BoldPictureName;
  lede: ReactNode;
  figures?: IndexFigure[];
  aside?: ReactNode;
  className?: string;
  /** The lede states the page's answer (a count today): marked so the first-screen check counts it. */
  ledeAnswers?: boolean;
}) {
  return (
    // Two columns by the header's own width, never the screen's: beside the data rail a 1024px screen leaves the
    // title a 256px column, and a heading on four lines.
    <header className={cn("@container pt-8 sm:pt-10", className)}>
      {/* The case box's finder opens in the dock's panel, under both columns: the box is too narrow to hold it. */}
      <FinderDock>
      {/* First things first, in one column at every width: the title, one line on what the list is, the way in,
          then the figures in one even row. Side by side, the title's column and the box's column never ended on the
          same line: one of them always stood over empty space, and the figures broke two and one. */}
      <div className="[&>*]:min-w-0">
        {picture ? <PagePicture name={picture} /> : null}{" "}
        <h1 className={`text-balance ${PAGE_TITLE}`}><KeepWhole>{title}</KeepWhole></h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-soft" data-answer={ledeAnswers ? "" : undefined}>
          {keepWhole(lede)}
        </p>{" "}
        {/* The box and the figures share one width, so their right edges meet (Dec 9 2026: the box stopped at 768 px
            over a figure row running the whole column). */}
        {aside ? <div className="mt-6 max-w-5xl">{aside}</div> : null}{" "}
        <IndexFigures figures={figures} className="mt-6 max-w-5xl" />
      </div>{" "}
      <FinderDockPanel className="mt-6" />
      </FinderDock>
    </header>
  );
}

/** One or two real answers to tap, under a search box. */
export function TryExamples({ examples, className }: { examples: readonly { label: string; href: string }[]; className?: string }) {
  if (examples.length === 0) return null;
  return (
    <p className={cn("mt-2 flex flex-wrap items-center gap-x-4 text-sm", className)}>
      <span className="font-bold text-muted-foreground">Try</span>{" "}
      {examples.map((e) => (
        <Fragment key={e.href}>
          <IntentLink href={e.href} className="link inline-flex min-h-11 items-center">
            {keepWhole(e.label)}
          </IntentLink>{" "}
        </Fragment>
      ))}
    </p>
  );
}

/**
 * A plain GET form into a list's table: no script, so it works before the
 * page's code has loaded, and the address it lands on can be shared. It
 * filters the list it sits on; the header's box is the site-wide search.
 */
export function IndexSearch({
  title,
  action,
  placeholder,
  note,
  footer,
  name = "q",
  button = "Filter",
  examples = [],
}: {
  title: string;
  /** The list page and its table's anchor, e.g. "/perm-employers#all", or another page that reads the field. */
  action: string;
  /** The query field the receiving page reads: `q` for a list, `case` for the case page. */
  name?: string;
  button?: string;
  placeholder: string;
  note?: ReactNode;
  footer?: ReactNode;
  /** Said under the box (TryExamples). */
  examples?: readonly { label: string; href: string }[];
}) {
  return (
    <form method="get" action={action} role="search" className="object p-5 sm:p-6">
      <label htmlFor="index-search" className="font-heading text-xl font-bold leading-tight">
        {keepWhole(title)}
      </label>{" "}
      {note ? <p className="mt-1 text-sm leading-relaxed text-soft">{keepWhole(note)}</p> : null}{" "}
      <div className={cn(BOX_ROW, "mt-3")}>
        <RecentSearchesField record="submit" className={BOX_FIELD}>
          <input
            maxLength={SEARCH_TEXT_MAX}
            id="index-search"
            name={name}
            type="search"
            required
            minLength={2}
            autoComplete="off"
            placeholder={placeholder}
            className={BOX_INPUT}
          />
        </RecentSearchesField>{" "}
        <button type="submit" className={BOX_BUTTON}>
          {button}
        </button>
      </div>{" "}
      <TryExamples examples={examples} />{" "}
      {footer ? <div className="mt-4 border-t-2 border-border pt-2 text-sm">{footer}</div> : null}
    </form>
  );
}

/**
 * The case box on a program's list page: the one shared lookup, labelled for
 * that program's numbers, for someone who landed here holding one.
 */
export function IndexLookup({
  title,
  note,
  source,
  searchHref = "/case-search",
  searchLabel,
  program,
}: {
  /** The box's question, said above it ("Have the number?"). */
  title: string;
  /** Kept for callers: the one box reads any number's shape itself. */
  example: string;
  note?: ReactNode;
  source: string;
  /** The kind of filing this list is of: the finder under the box opens on it. */
  program?: "perm" | "pwd" | "lca" | "seasonal";
  searchHref?: string;
  searchLabel?: string;
}) {
  return (
    <div className="object p-5 sm:p-6">
      <p className="text-base font-semibold">{keepWhole(title)}</p>{" "}
      <UniversalCaseBox
        className="mt-1"
        source={source}
        searchHref={searchHref}
        program={program}
        note={note}
        boxed
        // Left out, the finder says its own words for the full search.
        {...(searchLabel ? { searchLabel } : {})}
      />
    </div>
  );
}
