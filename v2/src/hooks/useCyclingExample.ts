"use client";

import { useEffect, useState } from "react";

/** How long each example shows. */
export const EXAMPLE_MS = 3000;
/** How many times the examples go round before they rest on the first. */
export const EXAMPLE_ROUNDS = 2;

/**
 * The example in an empty box, going through `examples` while nobody is using the box, so a reader sees every kind of
 * thing it takes (owner, Dec 2 2026). It never changes under a reader's eyes: it holds the one showing while the box is
 * `held` (focused, or holding text), waits while the tab is hidden, never moves for a reader who asks for less motion,
 * and after EXAMPLE_ROUNDS rounds rests on the first for good, so nothing goes round for ever (WCAG 2.2.2). The first
 * render is the first example on the server and in the browser alike.
 */
export function useCyclingExample(examples: readonly string[], held: boolean): string {
  const [step, setStep] = useState(0);
  const last = examples.length * EXAMPLE_ROUNDS;

  useEffect(() => {
    if (held || examples.length < 2 || step >= last) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A full step from now, and only while the tab can be seen: a hidden tab's timers run late and nobody reads it.
    const arm = () => {
      clearTimeout(timer);
      timer = document.hidden ? undefined : setTimeout(() => setStep((s) => s + 1), EXAMPLE_MS);
    };
    arm();
    document.addEventListener("visibilitychange", arm);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", arm);
    };
  }, [held, step, last, examples.length]);

  return examples.length ? examples[step % examples.length]! : "";
}
