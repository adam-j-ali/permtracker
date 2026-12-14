import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { ScrollCueBox } from "./scroll-cue-box";

/**
 * A box that scrolls sideways when what's inside is wider than the screen: a
 * table or a strip on a phone. It is a named region with a tab stop, so a
 * keyboard can reach it and scroll it with the arrow keys (WCAG 2.1.1); a box
 * holding only text and figures would otherwise be out of a keyboard's reach.
 *
 * `cue`: a table wide even on a computer shows that it scrolls, its far side
 * faded beside a button that scrolls to it (ScrollCueBox).
 *
 * A chart with hover figures scrolls inside `ChartTips` instead (its `scroll`
 * prop), which keeps one tab stop for the box and the figures together.
 */
export function ScrollBox({
  label,
  className,
  cue = false,
  children,
}: {
  /** What the box holds, read out when it takes focus. */
  label: string;
  className?: string;
  cue?: boolean;
  children: ReactNode;
}) {
  if (cue) {
    return (
      <ScrollCueBox label={label} className={className}>
        {children}
      </ScrollCueBox>
    );
  }
  return (
    // `relative` makes the box the anchor of anything absolutely placed inside it (a cell's sr-only label), so the box
    // clips it: anchored outside, it stretched the page past a phone's edge though nobody saw it (Nov 23 2026).
    <div role="region" aria-label={label} tabIndex={0} className={cn("scroll-box relative overflow-x-auto", className)}>
      {children}
    </div>
  );
}
