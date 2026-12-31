"use client";

/**
 * The dashboard's shared parts: a section with its heading, one row per case,
 * and an empty state. Every list on the dashboard draws its rows the same
 * way: the case on the left, the figure that matters on the right.
 */

import { type ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** A list's box under a widget's heading: its rows are divided by lines, and where the list ends is plain to see. */
export const WIDGET_LIST = "divide-y divide-border border-2 border-border bg-card";

/**
 * A widget's heading row, its section's first child, so the section's edge is drawn above it (part-edge, globals.css).
 * In a box that has its own edge (the deadlines board) the row carries the box's padding and a line under it.
 */
export function WidgetHeader({
  id,
  title,
  count,
  action,
  boxed = false,
}: {
  /** The heading's id, for the section's aria-labelledby. */
  id?: string;
  title: string;
  /** How many the section holds, said beside the heading. */
  count?: number;
  /** A link on the right: "Calendar", "All cases". */
  action?: ReactNode;
  /** Inside a box with an edge of its own. */
  boxed?: boolean;
}): ReactNode {
  return (
    <div className={cn("flex items-baseline justify-between gap-4", boxed ? "border-b border-border px-3 py-3 sm:px-5 sm:py-4" : "mb-3")}>
      <h2 id={id} className={SECTION_TITLE}>
        {title}
        {count !== undefined ? (
          <span className="ml-2 font-sans text-base font-normal text-muted-foreground">{count}</span>
        ) : null}
      </h2>
      {action ?? null}
    </div>
  );
}

/** The heading row's link, its tap area a full 44px tall. */
export function WidgetLink({ href, children }: { href: string; children: ReactNode }): ReactNode {
  return (
    <Link href={href} className="link inline-flex min-h-11 items-center text-sm">
      {children}
    </Link>
  );
}

/**
 * One case in a dashboard list. The whole row is the link. The case's name runs the row's full width on its own line,
 * so a narrow column (the deadlines' four, side by side) never cuts it to a few letters, and so does the line under it
 * (whose case it is); then the detail on the left and the figure (a countdown, a time) with its line on the right.
 * `split`: in a list as wide as the page, the detail sits beside the name from 768px up, so a row is two lines.
 */
export function WidgetRow({
  href,
  title,
  sub,
  detail,
  aside,
  asideDetail,
  asideClassName,
  testId,
  split = false,
  stripe,
}: {
  href: string;
  title: ReactNode;
  /** Under the title, as wide as the row: the person and their job (CaseWho). */
  sub?: ReactNode;
  detail?: ReactNode;
  aside?: ReactNode;
  asideDetail?: ReactNode;
  /** Colour for the figure: the urgency of a deadline. */
  asideClassName?: string;
  testId?: string;
  split?: boolean;
  /** The case's stage colour down the row's left edge (a StageStripe). */
  stripe?: ReactNode;
}): ReactNode {
  return (
    <Link
      href={href}
      data-testid={testId}
      className={cn(
        "group relative block min-h-14 px-3 py-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-4",
        split && "md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:items-center md:gap-x-6",
        stripe && "pl-5 sm:pl-6",
      )}
    >
      {stripe}
      <span className="block min-w-0">
        {/* Every row names a case: the privacy mask blurs it. */}
        <span className="block truncate font-semibold group-hover:text-primary-text" data-private>
          {title}
        </span>{" "}
        {sub ? <span className="block truncate text-sm text-muted-foreground">{sub}</span> : null}
      </span>{" "}
      <span className={cn("flex items-start justify-between gap-4", split && "md:items-center")}>
        <span className="min-w-0 flex-1">
          {detail ? <span className="line-clamp-3 text-sm text-muted-foreground">{detail}</span> : null}
        </span>{" "}
        {aside !== undefined || asideDetail !== undefined ? (
          <span className="shrink-0 text-right">
            {aside !== undefined ? (
              <span className={cn("block whitespace-nowrap text-sm font-semibold tabular-nums", asideClassName)}>{aside}</span>
            ) : null}
            {asideDetail !== undefined ? (
              <span className="block whitespace-nowrap text-sm text-muted-foreground">{asideDetail}</span>
            ) : null}
          </span>
        ) : null}
      </span>
    </Link>
  );
}

/** A section with nothing in it: one line saying so, and where to go instead. */
export function WidgetEmptyState({
  message,
  description,
  cta,
}: {
  message: string;
  description?: string;
  cta?: { href: string; label: string };
}): ReactNode {
  return (
    <div className="border-2 border-border bg-card px-4 py-6" role="status">
      <p className="text-base font-semibold">{message}</p>
      {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      {cta ? (
        <p className="mt-3 text-sm">
          <Link href={cta.href} className="link">
            {keepWhole(cta.label)}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
