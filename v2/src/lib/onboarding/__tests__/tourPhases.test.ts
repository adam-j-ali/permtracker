import { describe, expect, it } from "vitest";

import { TOUR_PHASES, tourPhasesFor } from "../constants";

/**
 * Each side of the app has its own tour, on the same machinery (OnboardingProvider, OnboardingTour). The case manager's
 * walks the deadlines, the case list, the calendar and Settings; the person waiting on their own green card gets a
 * short one of their home: the road, their numbers, adding a receipt or their PERM case, their alerts, and people like them.
 */
describe("the tour for each side", () => {
  it("keeps the case manager's tour, unchanged, for the managing side", () => {
    expect(tourPhasesFor("managing")).toBe(TOUR_PHASES);
  });

  it("gives the waiting side its own short tour of the green card home, on the dashboard alone", () => {
    const phases = tourPhasesFor("waiting");
    expect(phases.map((p) => p.page)).toEqual(["/dashboard"]);
    // Both start where the provider starts every tour.
    expect(phases[0]!.phase).toBe(TOUR_PHASES[0]!.phase);
    expect(phases[0]!.steps.map((s) => s.title)).toEqual([
      "Your road",
      "Your numbers",
      "Add a case number to your road",
      "Your alerts",
      "People like you",
    ]);
    expect(phases[0]!.steps.map((s) => s.element)).toEqual([
      "[data-tour='gc-road']",
      "[data-tour='gc-numbers']",
      "[data-tour='add-receipt']",
      "[data-tour='gc-alerts']",
      "[data-tour='gc-peers']",
    ]);
  });

  it("never walks the waiting side through the case manager's tools", () => {
    const words = JSON.stringify(tourPhasesFor("waiting"));
    expect(words).not.toMatch(/deadline|case list|calendar|caseload/i);
  });

  it("writes every step in the site's voice: no dashes for commas, no exclamation marks", () => {
    for (const side of ["waiting", "managing"] as const) {
      for (const step of tourPhasesFor(side).flatMap((p) => p.steps)) {
        expect(`${step.title} ${step.description}`).not.toMatch(/[—!]/);
      }
    }
  });
});
