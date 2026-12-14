import type { ReactNode } from "react";
import { TriangleIcon } from "@phosphor-icons/react/ssr";

import { FoldCaret } from "@/components/data/Fold";
import { cn } from "@/lib/utils";

/**
 * The site's notes and caveats (round 3, Oct 15 2026: grey paragraphs under a
 * heading read as boring and awkwardly set).
 *
 * - `AlertMark`: a rounded triangle outlined in PT green with a black "!",
 *   for a note that changes how the figures read.
 * - `NoteBanner`: a framed text banner with a blue edge (blue marks information; lime
 *   stays the main action's), the mark optional.
 * - `CaveatBox`: the soft yellow box (what a page can't tell you, a
 *   provisional figure), with the mark.
 * - `CaveatFold`: the same box, folded shut with a caret that says it opens.
 *
 * Plain server markup, no state. Text stays ink on every ground.
 */

export function AlertMark({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("relative inline-flex size-7 shrink-0 items-center justify-center", className)}>
      <TriangleIcon weight="bold" className="absolute inset-0 size-7 text-[#2ECC40]" />
      <span className="relative top-[2px] font-heading text-sm font-black leading-none text-black dark:text-white">!</span>
    </span>
  );
}

export function NoteBanner({
  children,
  alert = false,
  className,
}: {
  children: ReactNode;
  /** Show the triangle: the note changes how the figures read. */
  alert?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 border-2 border-l-[6px] border-border border-l-data-info bg-card px-4 py-3 text-base leading-relaxed text-foreground shadow-hard-sm",
        className,
      )}
    >
      {alert ? <AlertMark className="mt-px" /> : null}{" "}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/**
 * The caveat box, folded: its title is the summary, between the mark and a caret that turns when it opens, so a shut
 * box never reads as a heading with nothing under it. The body stays in the HTML open or shut, for search engines and
 * the page's own find. Native `<details>`: keyboard and screen readers work with no script.
 */
export function CaveatFold({ title, children, className }: { title: ReactNode; children: ReactNode; className?: string }) {
  return (
    <details className={cn("group/fold border-2 border-data-warn bg-soft-wait p-6 sm:p-8", className)}>
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-3 font-heading text-lg font-bold marker:content-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <AlertMark />{" "}
        <span className="min-w-0 flex-1">{title}</span>{" "}
        <FoldCaret className="text-foreground" />
      </summary>{" "}
      {children}
    </details>
  );
}

export function CaveatBox({
  title,
  children,
  className,
}: {
  title?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start gap-3 border-2 border-data-warn bg-soft-wait p-4 text-base leading-relaxed text-foreground", className)}>
      <AlertMark className="mt-px" />{" "}
      <div className="min-w-0 flex-1">
        {title ? <p className="font-heading font-bold">{title}</p> : null}{" "}
        <div className={title ? "mt-1" : undefined}>{children}</div>
      </div>
    </div>
  );
}
