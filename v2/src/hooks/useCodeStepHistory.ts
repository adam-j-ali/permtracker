"use client";

import { useEffect, useRef } from "react";

const MARK = "codeStep";
const isCodeStep = (state: unknown) => typeof state === "object" && state !== null && MARK in state;

/**
 * The code step of sign-in, sign-up and reset, as a step in the browser's history. The code box opens at the same
 * address, so without one Back left the page, and coming back meant asking for another code, which voids the first.
 * Forward opens the box again, on the visit that opened it.
 *
 * Returns the page's own way back: it closes the step and takes it out of the way of the next Back.
 */
export function useCodeStepHistory(open: boolean, close: () => void, reopen: () => void): () => void {
  const opened = useRef(false);
  const steps = useRef({ close, reopen });
  useEffect(() => {
    steps.current = { close, reopen };
  });

  useEffect(() => {
    if (!open) return;
    opened.current = true;
    // With Next's own keys in the state, its router leaves the step alone.
    if (!isCodeStep(window.history.state)) {
      window.history.pushState({ ...window.history.state, [MARK]: true }, "", window.location.href);
    }
  }, [open]);

  useEffect(() => {
    const onPop = ({ state }: PopStateEvent) => {
      // A link to a place on this page arrives here too, with no state.
      if (!state) return;
      if (!isCodeStep(state)) steps.current.close();
      else if (opened.current) steps.current.reopen();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  return () => {
    close();
    if (isCodeStep(window.history.state)) window.history.back();
  };
}
