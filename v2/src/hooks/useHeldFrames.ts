"use client";

import { usePublicQuery } from "@/hooks/usePublicQuery";
import type { CountedBy, HeldFrames, StepBasis } from "@/lib/stepTimes";

/** The question for the picks a time frame box over reported steps can offer: of one kind of case, or at one place. */
export function heldUrl(of: { steps: readonly string[] } & ({ basis: StepBasis; by?: CountedBy } | { place: string })): string {
  const steps = of.steps.join(",");
  return "place" in of
    ? `/api/place-steps?${new URLSearchParams({ held: "1", place: of.place, steps })}`
    : `/api/reported-step?${new URLSearchParams({ held: "1", steps, basis: of.basis, by: of.by ?? "finished" })}`;
}

/** The picks with a figure; undefined until read (and if the read fails), when the box offers them all. */
export function useHeldFrames(url: string | "skip"): HeldFrames | undefined {
  const { data, previous } = usePublicQuery<HeldFrames>(url);
  const got = data ?? previous;
  // An answer in another shape offers everything, as no answer does.
  return typeof got?.bits === "string" && Array.isArray(got.spans) ? got : undefined;
}
