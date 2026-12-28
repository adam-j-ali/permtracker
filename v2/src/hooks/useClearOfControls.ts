"use client";

import { useEffect, useState, type RefObject } from "react";

/** What a floating button must not rest on: anything a person presses or types in. */
const CONTROLS = 'a[href], button, input, select, textarea, summary, [role="button"], [role="switch"], [role="combobox"]';
/** A control counts as covered once this much of it is hidden. A row that's one wide link never is. */
const COVERED_SHARE = 0.12;
/** The hard shadow the button draws past its right and lower edges, which hides what's under it too. */
const SHADOW_PX = 4;
/** The page has come to rest this long after the last scroll. */
const SETTLED_MS = 150;
/** How far up the button may step, in its own heights. */
const MAX_STEPS = 3;
/** Points looked at across the button's width and down its column, close enough together to meet a 44px control. */
const LOOK_EVERY = 14;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

function covers(button: Box, control: Box): boolean {
  const wide = Math.min(button.left + button.width, control.left + control.width) - Math.max(button.left, control.left);
  const high = Math.min(button.top + button.height, control.top + control.height) - Math.max(button.top, control.top);
  return wide > 0 && high > 0 && wide * high > COVERED_SHARE * control.width * control.height;
}

/** How many pixels up from `home` the button clears every control, or 0 when no nearby spot does. */
export function clearLift(home: Box, controls: readonly Box[]): number {
  for (let step = 0; step <= MAX_STEPS; step++) {
    const lift = step * home.height;
    if (!controls.some((c) => covers({ ...home, top: home.top - lift }, c))) return lift;
  }
  return 0;
}

/** The controls drawn in the button's own column, from its corner up to the highest place it may step to. */
function controlsInColumn(home: Box, floating: HTMLElement): Box[] {
  const found = new Set<Element>();
  for (let y = home.top - MAX_STEPS * home.height; y <= home.top + home.height; y += LOOK_EVERY) {
    for (let x = home.left; x <= home.left + home.width; x += LOOK_EVERY) {
      for (const el of document.elementsFromPoint(x, y)) {
        const control = floating.contains(el) ? null : el.closest(CONTROLS);
        if (control) found.add(control);
      }
    }
  }
  return [...found].map((el) => el.getBoundingClientRect());
}

/**
 * For a button fixed to the corner: how far up it should stand so it doesn't cover a control under it, worked out each
 * time the page comes to rest. `floating` is the fixed element; put the lift on something inside it, so its own place
 * stays the corner.
 */
export function useClearOfControls(floating: RefObject<HTMLElement | null>): number {
  const [lift, setLift] = useState(0);

  useEffect(() => {
    let timer: number | undefined;
    const settle = () => {
      const el = floating.current;
      if (!el) return;
      const home = { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth + SHADOW_PX, height: el.offsetHeight + SHADOW_PX };
      if (el.offsetHeight > 0) setLift(clearLift(home, controlsInColumn(home, el)));
    };
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, SETTLED_MS);
    };
    later();
    window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("resize", later);
    // The page under it changes without a scroll too: a list loads, a part opens.
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(later);
    ro?.observe(document.body);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", later);
      window.removeEventListener("resize", later);
      ro?.disconnect();
    };
  }, [floating]);

  return lift;
}
