import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import { StrictMode } from "react";

const nav = vi.hoisted(() => ({ pathname: "/cases", push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push }),
}));

interface Config {
  steps: Array<{ element?: () => Element; popover?: { title?: string } }>;
  doneBtnText?: string;
  overlayClickBehavior?: string;
}
const drive = vi.hoisted(() => ({ configs: [] as unknown[] }));
const shown = () => drive.configs as Config[];
vi.mock("driver.js", () => ({
  driver: (config: unknown) => {
    drive.configs.push(config);
    return { drive: vi.fn(), destroy: vi.fn(), moveNext: vi.fn(), refresh: vi.fn(), hasNextStep: () => false, getActiveIndex: () => 0 };
  },
}));
vi.mock("driver.js/dist/driver.css", () => ({}));

import { OnboardingTour } from "../OnboardingTour";
import { tourPhasesFor } from "@/lib/onboarding/constants";
import type { TourPhaseConfig } from "@/lib/onboarding/types";

const PAGES: TourPhaseConfig[] = [
  { phase: "cases", label: "Cases", page: "/cases", steps: [{ element: "[data-tour='cases-list']", title: "Your case list", description: "Every case." }] },
  { phase: "calendar", label: "Calendar", page: "/calendar", steps: [{ element: "[data-tour='calendar-view']", title: "Calendar", description: "Every date." }] },
];

/** Puts a part on the page; jsdom lays nothing out, so it's given a box. */
function part(tour: string) {
  const target = document.createElement("section");
  target.setAttribute("data-tour", tour);
  target.getClientRects = () => [{}] as unknown as DOMRectList;
  document.body.appendChild(target);
  return target;
}
const titles = (c: Config) => c.steps.map((s) => s.popover?.title);

/**
 * Oct 26 2026: on an account with no cases, Cases and Calendar showed their empty screens, the tour found no
 * target within 4 seconds and moved on in silence, which looked like the tour advancing by itself.
 */
describe("OnboardingTour", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    drive.configs.length = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it("shows the page's step in the middle of the screen when its target never appears, and never skips it", () => {
    nav.pathname = "/cases";
    const onPhaseComplete = vi.fn();
    render(<OnboardingTour active tourPhase="cases" phases={PAGES} onPhaseComplete={onPhaseComplete} onTourSkip={vi.fn()} />);
    act(() => {
      vi.advanceTimersByTime(4_500);
    });
    expect(drive.configs).toHaveLength(0);
    act(() => {
      vi.advanceTimersByTime(6_000);
    });
    expect(onPhaseComplete).not.toHaveBeenCalled();
    expect(drive.configs).toHaveLength(1);
    const step = shown()[0]!.steps[0]!;
    expect(step.element).toBeUndefined();
    expect(step.popover?.title).toBe("Your case list");
  });

  it("points at the page's target when it's there", () => {
    nav.pathname = "/calendar";
    part("calendar-view");
    render(<OnboardingTour active tourPhase="calendar" phases={PAGES} onPhaseComplete={vi.fn()} onTourSkip={vi.fn()} />);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(drive.configs).toHaveLength(1);
    expect(titles(shown()[0]!)).toEqual(["Calendar"]);
  });

  it("walks the waiting side's stops in order, leaving out a part that never arrives", () => {
    nav.pathname = "/dashboard";
    nav.push.mockClear();
    for (const tour of ["add-receipt", "gc-road"]) part(tour);
    render(
      <OnboardingTour active tourPhase="dashboard" phases={tourPhasesFor("waiting")} onPhaseComplete={vi.fn()} onTourSkip={vi.fn()} />,
    );
    // The figures come after the page: two seconds in, the tour is still waiting for them.
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(drive.configs).toHaveLength(0);
    part("gc-numbers");
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(nav.push).not.toHaveBeenCalled();
    // People like you isn't on this page.
    expect(titles(shown()[0]!)).toEqual(["Where your case is", "Your numbers", "Add what you have"]);
    expect(shown()[0]!.doneBtnText).toBe("Done");
  });

  it("doesn't bring back a reader who leaves the page mid-tour, and starts over when they return", () => {
    nav.pathname = "/calendar";
    nav.push.mockClear();
    part("calendar-view");
    const tour = () => <OnboardingTour active tourPhase="calendar" phases={PAGES} onPhaseComplete={vi.fn()} onTourSkip={vi.fn()} />;
    const { rerender } = render(tour());
    act(() => {
      vi.advanceTimersByTime(600);
    });
    nav.pathname = "/cases/abc";
    rerender(tour());
    rerender(tour());
    expect(nav.push).not.toHaveBeenCalled();
    nav.pathname = "/calendar";
    rerender(tour());
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(drive.configs).toHaveLength(2);
  });

  it("lights a box over the part, and a tap on the dimmed page doesn't end the tour", () => {
    nav.pathname = "/calendar";
    part("calendar-view");
    render(<OnboardingTour active tourPhase="calendar" phases={PAGES} onPhaseComplete={vi.fn()} onTourSkip={vi.fn()} />);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    const light = shown()[0]!.steps[0]!.element!();
    expect(light).toHaveAttribute("aria-hidden", "true");
    expect(light).toBeInTheDocument();
    expect(shown()[0]!.overlayClickBehavior).toBe("none");
  });

  // Found on the dev server (Dec 9 2026): React's development double run cleared the first run's poll, and the second
  // run bailed as "already started", so no tour ever showed under `next dev`.
  it("starts once under React's strict mode, which runs every effect twice", () => {
    nav.pathname = "/calendar";
    part("calendar-view");
    render(
      <StrictMode>
        <OnboardingTour active tourPhase="calendar" phases={PAGES} onPhaseComplete={vi.fn()} onTourSkip={vi.fn()} />
      </StrictMode>,
    );
    act(() => {
      vi.advanceTimersByTime(1_200);
    });
    expect(drive.configs).toHaveLength(1);
    expect(titles(shown()[0]!)).toEqual(["Calendar"]);
  });

  it("walks the case manager's tour when given no phases, and says Continue only while another page follows", () => {
    nav.pathname = "/dashboard";
    for (const tour of ["deadline-hero", "summary-tiles", "nav-menu", "chat-bubble"]) part(tour);
    const { unmount } = render(<OnboardingTour active tourPhase="dashboard" onPhaseComplete={vi.fn()} onTourSkip={vi.fn()} />);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(titles(shown()[0]!)).toHaveLength(4);
    expect(shown()[0]!.doneBtnText).toBe("Done");
    unmount();
    nav.pathname = "/cases";
    part("cases-list");
    render(<OnboardingTour active tourPhase="cases" phases={PAGES} onPhaseComplete={vi.fn()} onTourSkip={vi.fn()} />);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(shown()[1]!.doneBtnText).toBe("Continue");
  });
});
