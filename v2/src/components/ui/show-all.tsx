"use client";

/**
 * A long text or list a person typed, shown to a set height with "Show all"
 * under it. The button appears only when something is really cut off.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function ShowAll({ children, maxHeight = "6em", className }: { children: ReactNode; maxHeight?: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [cut, setCut] = useState(false);
  const [open, setOpen] = useState(false);
  const id = useId();

  useEffect(() => {
    const el = box.current;
    if (!el || open) return;
    const measure = () => setCut(el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    // The content too: an edit can lengthen it without changing the capped box.
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    if (el.firstElementChild) watch.observe(el.firstElementChild);
    return () => watch.disconnect();
  }, [open, children]);

  return (
    <div className={cn("min-w-0 break-words", className)}>
      <div
        ref={box}
        id={id}
        style={open ? undefined : { maxHeight, overflow: "hidden" }}
        // A keyboard reaching something in the cut-off part opens it: focus is never on what can't be seen.
        onFocus={() => {
          if (!cut || open) return;
          if (box.current) box.current.scrollTop = 0;
          setOpen(true);
        }}
      >
        <div>{children}</div>
      </div>
      {cut ? (
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={id} className="link inline-flex min-h-11 items-center font-semibold">
          {open ? "Show less" : "Show all"}
        </button>
      ) : null}
    </div>
  );
}
