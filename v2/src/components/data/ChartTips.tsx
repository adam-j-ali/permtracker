"use client";

import { useCallback, useRef, useState } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { useRouter } from "next/navigation";

import { cn } from "@/lib/utils";
import { pushWithProgress } from "@/lib/navigationProgress";

import { nearestMark } from "./chartTouch";
import { TipBox } from "./TipBox";
import { useFinger } from "./useFinger";

/**
 * Exact figures on hover, tap or arrow key, for any chart on the site.
 *
 * Charts here are drawn by hand (HTML bars or inline SVG) and rendered on the
 * server. Each mark that has something to say carries it as `data-tip`, lines
 * split by "\n" with the first line as the heading:
 *
 *   <div data-tip={"Wed, Sep 30\n901 decided\n840 certified"} ... />
 *
 * Wrapping the chart in `<ChartTips label="...">` is the only client code a
 * chart needs. The marks stay server markup, so the chart is complete without
 * JavaScript, and every chart's tooltip looks and behaves the same:
 *   - a mouse shows the mark under the pointer;
 *   - a finger shows its mark as it lands, the next ones as it slides along, and the last stays until the next tap
 *     (useFinger). A tap just over a short column still means that column (chartTouch.ts);
 *   - the chart is one tab stop, and the arrow keys step through the marks
 *     (Home and End jump, Escape closes), with the figure read out politely.
 *
 * The pop-up itself is drawn on the page, outside the chart (TipBox).
 *
 * A mark that has a page behind it carries it as `data-href`, and opens it the
 * way people already try to: a click, a second tap on the mark a tap is
 * showing, or Enter. A mark picked by a tap also has the link in its pop-up,
 * named for it ("Open March 2025", from its `data-open`, else the tip's
 * heading): on phones the homepage's month chart drew 151 of 204 rapid repeat
 * taps in a week (Dec 2026, PostHog), people tapping to compare months with
 * nothing saying how to open one. In the pop-up it moves nothing on the page.
 *
 * A chart whose marks open into something in place (a year into its months) passes `onOpen` in place of the pages: the
 * same click, second tap or Enter hands it the mark, and a tap's pop-up has the same "Open ..." as a button.
 *
 * A chart still owns its accessible summary (an `aria-label` or a screen-reader
 * table); the pop-up adds detail, it isn't the only route to the numbers.
 *
 * A chart should fit a phone. One that can't scrolls sideways: pass the scroll
 * box's classes as `scroll` instead of wrapping the chart in an
 * `overflow-x-auto` div, so the tab stop sits on the box that scrolls, a
 * keyboard reaches it and the arrow keys bring each mark into view (WCAG 2.1.1).
 */

interface Shown {
  lines: string[];
  /** The mark's page, when it has one. */
  href: string | null;
  /** What the link to it calls it: the mark's `data-open`, else the tip's heading. */
  name: string;
  /** Picked by a tap or the keyboard, so it stays until the next pick: a tap's shows the link to the mark's page. */
  pinned: "touch" | "keys" | null;
}

/** The marks a reader can reach: a chart drawn twice (a phone's and a wider one) has one drawing out of the page. */
function marks(root: HTMLElement): Element[] {
  return Array.from(root.querySelectorAll("[data-tip]")).filter((el) => el.checkVisibility?.() ?? true);
}

export function ChartTips({
  label,
  className,
  scroll,
  startAtEnd = false,
  onOpen,
  children,
}: {
  /** What the chart shows, for the keyboard focus announcement. */
  label: string;
  className?: string;
  /** Classes for a box the chart scrolls sideways in; omit for a chart that fits. */
  scroll?: string;
  /** A scrolling chart whose newest end is on the right opens scrolled there. */
  startAtEnd?: boolean;
  /** What opening a mark does, for marks with no page of their own. */
  onOpen?: (mark: Element) => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const openAtEnd = useCallback(
    (el: HTMLDivElement | null) => {
      if (el && startAtEnd) el.scrollLeft = el.scrollWidth;
    },
    [startAtEnd],
  );
  const [shown, setShown] = useState<Shown | null>(null);
  const activeRef = useRef<Element | null>(null);
  const pinnedRef = useRef<Shown["pinned"]>(null);
  const activeMark = useCallback(() => activeRef.current, []);
  const chartBox = useCallback(() => ref.current, []);
  const router = useRouter();
  const open = (el: Element | null, target?: EventTarget | null): boolean => {
    // A real link or button inside the mark does its own job.
    if (target instanceof Element && target.closest("a, button")) return false;
    const href = el?.getAttribute("data-href");
    if (!href) {
      if (el && onOpen) onOpen(el);
      return Boolean(el && onOpen);
    }
    // A row on this page: the browser's own move, so `:target` marks the row (the router's push doesn't).
    if (href.startsWith("#")) window.location.hash = href;
    else pushWithProgress(router, href);
    return true;
  };

  const hide = useCallback(() => {
    activeRef.current?.removeAttribute("data-tip-active");
    activeRef.current = null;
    pinnedRef.current = null;
    setShown(null);
  }, []);

  const show = useCallback((el: Element, pinned: Shown["pinned"] = null) => {
    // A mouse crossing one mark asks many times.
    if (activeRef.current === el && pinned === null) return;
    if (activeRef.current !== el) {
      activeRef.current?.removeAttribute("data-tip-active");
      el.setAttribute("data-tip-active", "");
      activeRef.current = el;
    }
    pinnedRef.current = pinned;
    const lines = (el.getAttribute("data-tip") ?? "").split("\n");
    setShown({ lines, href: el.getAttribute("data-href"), name: el.getAttribute("data-open") || lines[0]!, pinned });
  }, []);

  const markAt = (target: EventTarget | null): Element | null => {
    const el = target instanceof Element ? target.closest("[data-tip]") : null;
    return el && ref.current?.contains(el) ? el : null;
  };

  /** The mark a finger at (x, y) means: the one it's on, else the nearest one of the drawing it's on. */
  const markNear = (target: Element | null, x: number, y: number): Element | null => {
    const on = markAt(target);
    if (on || !target || !ref.current?.contains(target)) return on;
    const all = marks(target as HTMLElement);
    return all[nearestMark(all.map((el) => el.getBoundingClientRect()), x, y)] ?? null;
  };

  const finger = useFinger<Element>({
    at: markNear,
    current: () => activeRef.current,
    show: (el) => show(el, "touch"),
    hide,
    again: (target) => {
      // The showing mark, not the one under the finger: a tap over a short column means that column.
      if (!open(activeRef.current, target)) hide();
    },
  });

  const step = (by: number | "first" | "last") => {
    const root = ref.current;
    if (!root) return;
    const all = marks(root);
    if (all.length === 0) return;
    const at = activeRef.current ? all.indexOf(activeRef.current) : -1;
    const next =
      by === "first" ? 0 : by === "last" ? all.length - 1 : at < 0 ? (by > 0 ? 0 : all.length - 1) : Math.min(all.length - 1, Math.max(0, at + by));
    const el = all[next]!;
    // A wide chart scrolls inside its own box on a phone; keep the mark the
    // keyboard just reached in view.
    el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    show(el, "keys");
  };

  // One tab stop for the whole chart, on the scroll box when there is one;
  // the arrow keys move inside it.
  const stop = {
    tabIndex: 0,
    role: "group",
    "aria-label": `${label}. Use the arrow keys to read each value.`,
  } as const;

  return (
    <div
      ref={ref}
      {...(scroll === undefined ? stop : {})}
      className={cn("chart-tips relative", className)}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse") return finger.move(e);
        const el = markAt(e.target);
        if (el) show(el);
        else if (activeRef.current) hide();
      }}
      onPointerLeave={(e) => {
        // With a mouse resting on the chart, a tap makes the browser say the mouse left: the tap's own pop-up stays.
        if (e.pointerType === "mouse" && pinnedRef.current === null) hide();
      }}
      onPointerDown={(e) => {
        if (e.pointerType !== "mouse") finger.down(e);
      }}
      onPointerCancel={finger.cancel}
      onPointerUp={(e) => {
        // A mouse already shows marks on hover, so its click opens the mark's
        // page when it has one. A tap shows a mark and keeps it until the next
        // tap; a second tap on the same mark opens its page.
        if (e.pointerType !== "mouse") finger.up(e);
        else if (e.button === 0) open(markAt(e.target), e.target);
      }}
      onKeyDown={(e) => {
        // A box or a picker inside the chart (a table's rows-per-page) keeps its own arrow keys.
        if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return;
        const keys: Record<string, number | "first" | "last"> = {
          ArrowRight: 1,
          ArrowDown: 1,
          ArrowLeft: -1,
          ArrowUp: -1,
          Home: "first",
          End: "last",
        };
        if (e.key === "Escape") {
          hide();
          return;
        }
        if (e.key === "Enter" && open(activeRef.current)) {
          e.preventDefault();
          return;
        }
        const by = keys[e.key];
        if (by === undefined) return;
        e.preventDefault();
        step(by);
      }}
      onBlur={(e) => {
        // A press on the pop-up's own link or button moves the focus there: the pop-up stays until its click lands.
        const to = e.relatedTarget;
        if (!e.currentTarget.contains(to) && !(to instanceof Element && to.closest(".chart-tip"))) hide();
      }}
    >
      {scroll === undefined ? (
        children
      ) : (
        <div {...stop} ref={openAtEnd} className={cn("chart-tips-scroll relative overflow-x-auto", scroll)}>
          {children}
        </div>
      )}
      <div role="status" aria-live="polite" className="sr-only">
        {shown ? `${shown.lines.join(", ")}${shown.pinned === "keys" && (shown.href || onOpen) ? `. Press Enter to open ${shown.name}` : ""}` : ""}
      </div>
      {shown ? (
        <TipBox lines={shown.lines} mark={activeMark} chart={chartBox} onOutside={hide}>
          {shown.pinned === "touch" && shown.href ? (
            shown.href.startsWith("#") ? (
              <a href={shown.href} tabIndex={-1} className="chart-tip-open">
                Open {shown.name}
              </a>
            ) : (
              <IntentLink href={shown.href} tabIndex={-1} className="chart-tip-open">
                Open {shown.name}
              </IntentLink>
            )
          ) : shown.pinned === "touch" && onOpen ? (
            <button type="button" tabIndex={-1} className="chart-tip-open" onClick={() => open(activeRef.current)}>
              Open {shown.name}
            </button>
          ) : null}
        </TipBox>
      ) : null}
    </div>
  );
}
