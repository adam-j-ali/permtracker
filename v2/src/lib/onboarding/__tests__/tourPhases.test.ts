import { describe, expect, it } from "vitest";

import { TOUR_PHASES, tourPhasesFor } from "../constants";

/**
 * Each side of the app has its own tour, on the same machinery (OnboardingProvider, OnboardingTour): at most four stops,
 * all on the dashboard, what helps first.
 */
describe("the tour for each side", () => {
  it("starts the managing side at what's due, and never turns the page", () => {
    expect(tourPhasesFor("managing")).toBe(TOUR_PHASES);
    expect(TOUR_PHASES.map((p) => p.page)).toEqual(["/dashboard"]);
    expect(TOUR_PHASES[0]!.steps[0]!.element).toBe("[data-tour='deadline-hero']");
  });

  it("is short on both sides: four stops at most, 20 words or fewer on each", () => {
    for (const side of ["waiting", "managing"] as const) {
      const steps = tourPhasesFor(side).flatMap((p) => p.steps);
      expect(steps.length).toBeLessThanOrEqual(4);
      for (const step of steps) expect(step.description.split(/\s+/).length, step.title).toBeLessThanOrEqual(20);
    }
  });

  it("gives the waiting side its own short tour of the green card home, on the dashboard alone", () => {
    const phases = tourPhasesFor("waiting");
    expect(phases.map((p) => p.page)).toEqual(["/dashboard"]);
    // Both start where the provider starts every tour.
    expect(phases[0]!.phase).toBe(TOUR_PHASES[0]!.phase);
    expect(phases[0]!.steps.map((s) => s.title)).toEqual([
      "Where your case is",
      "How you compare",
      "Your numbers",
      "Add what you have",
    ]);
    expect(phases[0]!.steps.map((s) => s.element)).toEqual([
      "[data-tour='gc-road']",
      "[data-tour='gc-peers']",
      "[data-tour='gc-numbers']",
      "[data-tour='add-receipt']",
    ]);
  });

  it("never walks the waiting side through the case manager's tools", () => {
    const words = JSON.stringify(tourPhasesFor("waiting"));
    expect(words).not.toMatch(/deadline|case list|calendar|caseload|client/i);
  });

  it("writes every step in the site's voice: no dashes for commas, no exclamation marks", () => {
    for (const side of ["waiting", "managing"] as const) {
      for (const step of tourPhasesFor(side).flatMap((p) => p.steps)) {
        expect(`${step.title} ${step.description}`).not.toMatch(/[—!]/);
      }
    }
  });
});
