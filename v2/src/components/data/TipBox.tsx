"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { placeTip } from "./chartTouch";

/**
 * The pop-up of any chart, drawn at the end of the page and placed by its measured size: over its mark, inside the
 * screen, under the page's header. Drawn inside the chart, any box around it that scrolls or clips cut its first lines
 * off, and an SVG shrank its text on a phone.
 */
export function TipBox({
  lines,
  mark,
  chart,
  onOutside,
  within,
  children,
}: {
  /** The first is the heading. */
  lines: readonly string[];
  /** The mark it's about, as it stands now. */
  mark: () => Element | null;
  /** The chart it belongs to: a tap outside both puts it away, and a scroll inside moves it. */
  chart: () => Element | null;
  onOutside: () => void;
  /** A box it stays inside, left to right, as well as inside the screen. */
  within?: () => Element | null;
  /** Under the lines: the link to the mark's page. */
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // The pop-up opens under the finger when its mark has no room above, and the browser gives that same tap's click to
  // whatever is there when the finger lifts. Its link opens only on a press that began on the pop-up.
  const pressed = useRef(false);

  const place = useCallback(() => {
    const tip = ref.current;
    const box = mark()?.getBoundingClientRect();
    if (!tip || !box) return;
    // A mark scrolled out of its own box takes its pop-up out of sight with it.
    const scroller = chart()?.querySelector(":scope > .chart-tips-scroll")?.getBoundingClientRect();
    const middle = (box.left + box.right) / 2;
    tip.style.visibility = scroller && (middle < scroller.left - 1 || middle > scroller.right + 1) ? "hidden" : "visible";
    const width = document.documentElement.clientWidth;
    const header = document.elementFromPoint?.(width / 2, 4)?.closest("header");
    const at = placeTip(box, { width: tip.offsetWidth, height: tip.offsetHeight }, { width, height: window.innerHeight, top: header?.getBoundingClientRect().bottom ?? 0 }, within?.()?.getBoundingClientRect());
    const page = (tip.offsetParent ?? document.documentElement).getBoundingClientRect();
    // Moved, never laid out again: a new left and top on every mark counts as the page jumping.
    tip.style.transform = `translate(${Math.round(at.left - page.left)}px, ${Math.round(at.top - page.top)}px)`;
  }, [mark, chart, within]);

  // Every draw is a new mark or new words, so a new size.
  useLayoutEffect(place);

  useEffect(() => {
    const root = chart();
    const outside = (e: PointerEvent) => {
      const at = e.target instanceof Node ? e.target : null;
      if (e.pointerType !== "mouse" && !root?.contains(at) && !ref.current?.contains(at)) onOutside();
    };
    root?.addEventListener("scroll", place, { capture: true, passive: true });
    window.addEventListener("resize", place);
    document.addEventListener("pointerdown", outside);
    return () => {
      root?.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", outside);
    };
  }, [chart, place, onOutside]);

  return createPortal(
    <div
      ref={ref}
      aria-hidden="true"
      className="chart-tip"
      onPointerDownCapture={() => {
        pressed.current = true;
      }}
      // A press here never moves the focus: a chart that loses it puts its pop-up away, and the link would be gone
      // before its click. The chart can't tell where the focus went, since Safari names no link a tap lands on.
      onMouseDownCapture={(e) => e.preventDefault()}
      onClickCapture={(e) => {
        if (!pressed.current) {
          e.preventDefault();
          e.stopPropagation();
        }
        pressed.current = false;
      }}
    >
      {lines.map((line, i) => (
        <span key={i} className="block">
          {line}
        </span>
      ))}
      {children}
    </div>,
    document.body,
  );
}
