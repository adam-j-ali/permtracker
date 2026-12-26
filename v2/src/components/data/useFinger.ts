import { useEffect, useRef, type PointerEvent } from "react";

/** A finger that stays this long is a tap, not the start of a scroll: long enough that scrolling past a chart shows nothing. */
const LANDED_MS = 60;
/** How far a finger moves before it's sliding along the chart. */
const SLIDE_PX = 8;

/** A control inside a chart keeps its own tap. */
const CONTROL = "a, button, input, select, textarea, summary, label";

interface Finger<T> {
  id: number;
  x: number;
  y: number;
  /** What was showing before it landed. */
  was: T | null;
  slid: boolean;
  timer: number;
}

/**
 * Reading a chart with a finger, the same way on every chart: its mark shows as the finger lands, the next ones as it
 * slides along, and the last stays after it lifts. A second tap on the same mark is `again`. A scroll that starts on
 * the chart leaves what was showing. Pointer handlers for touch and pen; a mouse is the chart's own.
 */
export function useFinger<T>({
  at,
  current,
  show,
  hide,
  again,
}: {
  /** The mark a finger at (x, y) over `target` means. */
  at: (target: Element | null, x: number, y: number) => T | null;
  current: () => T | null;
  show: (mark: T) => void;
  hide: () => void;
  /** A second tap on the mark that's showing. */
  again: (target: Element) => void;
}) {
  const finger = useRef<Finger<T> | null>(null);
  useEffect(() => () => window.clearTimeout(finger.current?.timer), []);

  const lift = () => {
    const f = finger.current;
    window.clearTimeout(f?.timer);
    finger.current = null;
    return f;
  };
  const onControl = (e: PointerEvent) => e.target instanceof Element && e.target.closest(CONTROL) !== null;

  return {
    down(e: PointerEvent) {
      if (onControl(e)) return;
      const { clientX: x, clientY: y } = e;
      const target = e.target as Element;
      lift();
      const land = () => {
        const mark = at(target, x, y);
        if (mark !== null) show(mark);
      };
      finger.current = { id: e.pointerId, x, y, was: current(), slid: false, timer: window.setTimeout(land, LANDED_MS) };
    },
    move(e: PointerEvent) {
      const f = finger.current;
      if (!f || f.id !== e.pointerId || (!f.slid && Math.abs(e.clientX - f.x) < SLIDE_PX)) return;
      f.slid = true;
      window.clearTimeout(f.timer);
      const mark = at(document.elementFromPoint?.(e.clientX, e.clientY) ?? null, e.clientX, e.clientY);
      if (mark !== null && mark !== current()) show(mark);
    },
    up(e: PointerEvent) {
      const f = lift();
      if (f?.slid || onControl(e)) return;
      const was = f ? f.was : current();
      const mark = at(e.target as Element, e.clientX, e.clientY);
      if (mark === null) hide();
      else if (mark !== was) show(mark);
      else again(e.target as Element);
    },
    cancel() {
      const f = lift();
      if (!f || f.was === current()) return;
      if (f.was !== null) show(f.was);
      else hide();
    },
  };
}
