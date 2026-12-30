"use client";

import { ArrowLeftIcon, ArrowRightIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

type More = "" | "start" | "end" | "both";

/** A small button inside the faded edge (5rem, globals.css), so it covers only the part that's already faded. On a phone
    it's the arrow alone: with its word it covered the heading of the column coming into view. */
const CHIP =
  "absolute top-2 z-10 inline-flex h-11 min-w-11 items-center justify-center gap-1 border-2 border-foreground bg-card px-2 text-sm font-semibold text-foreground hover:bg-tint print:hidden";

/**
 * ScrollBox's `cue`: a box whose table is wider than it shows that it scrolls. The side with more fades out
 * (globals.css, `.scroll-box[data-more]`), and a button on that side scrolls to it, for a mouse with no sideways wheel.
 * The box itself stays the keyboard's way in (a tab stop the arrow keys scroll), so the buttons are a pointer's only:
 * out of the tab order and hidden from a screen reader, which reads every cell wherever the box is scrolled.
 */
export function ScrollCueBox({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const watch = useRef<ResizeObserver | null>(null);
  const [more, setMore] = useState<More>("");

  const measure = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const start = el.scrollLeft > 1;
    const end = el.scrollLeft < el.scrollWidth - el.clientWidth - 1;
    const next: More = start && end ? "both" : start ? "start" : end ? "end" : "";
    setMore((was) => (was === next ? was : next));
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.addEventListener("scroll", measure, { passive: true });
    watch.current = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    watch.current?.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      watch.current?.disconnect();
      watch.current = null;
    };
  }, [measure]);

  // Every render: the table inside may be a new one. Watching it reports its size after layout, which measures, so no
  // width is read while a long page is loading, and a table inside a closed fold is laid out only when it's opened.
  useEffect(() => {
    const table = box.current?.firstElementChild;
    if (table) watch.current?.observe(table);
  });

  const go = (to: "start" | "end") => {
    const el = box.current;
    if (!el) return;
    const behavior = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    el.scrollTo({ left: to === "start" ? 0 : el.scrollLeft + Math.round(el.clientWidth * 0.8), behavior });
  };

  return (
    <div className={cn("relative", className)}>
      <div
        ref={box}
        role="region"
        aria-label={label}
        tabIndex={0}
        data-more={more || undefined}
        className="scroll-box relative overflow-x-auto"
      >
        {children}
      </div>
      {more === "start" || more === "both" ? (
        <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => go("start")} className={cn(CHIP, "left-0")}>
          <ArrowLeftIcon aria-hidden="true" className="size-4" />{" "}
          <span className="max-sm:hidden">Back</span>
        </button>
      ) : null}
      {more === "end" || more === "both" ? (
        <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => go("end")} className={cn(CHIP, "right-0")}>
          <span className="max-sm:hidden">More</span>{" "}
          <ArrowRightIcon aria-hidden="true" className="size-4" />
        </button>
      ) : null}
    </div>
  );
}
