"use client";

import { useEffect, useRef, useCallback } from "react";
import { useRouter, usePathname } from "next/navigation";
import { driver, type DriveStep } from "driver.js";
import "driver.js/dist/driver.css";
import "./tour.css";
import { TOUR_PHASES } from "@/lib/onboarding/constants";
import { placeStop, TOUR_GAP } from "@/lib/onboarding/tourPlacement";
import type { TourPhase, TourPhaseConfig } from "@/lib/onboarding/types";
import { pushWithProgress } from "@/lib/navigationProgress";

interface OnboardingTourProps {
  active: boolean;
  tourPhase: TourPhase;
  /** The side's tour (tourPhasesFor); the case manager's when none is given. */
  phases?: readonly TourPhaseConfig[];
  onPhaseComplete: () => void;
  onTourSkip: () => void;
}

/** The part of the page a stop names, when it's on screen: a link the layout hides at this width can't be shown. */
function partOf(selector: string): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(selector)].find((el) => el.getClientRects().length > 0) ?? null;
}

/** A part that stays put while the page scrolls: the header's links, the chat button. */
function staysPut(el: HTMLElement): boolean {
  for (let at: HTMLElement | null = el; at; at = at.parentElement) {
    if (/^(fixed|sticky)$/.test(getComputedStyle(at).position)) return true;
  }
  return false;
}

/** Before the card is drawn and measured, a card's usual height. */
const USUAL_CARD = 220;
const PHONE = 640;

/**
 * The light of one stop: an empty box laid over the part, no taller than the screen has room for beside the card
 * (placeStop). The library lights the box rather than the part, so a part of 2,700 pixels never fills the screen with the
 * card on top of it.
 */
class StopLight {
  readonly box = document.createElement("div");
  private scrolledTo: number | null = null;
  private card = USUAL_CARD;

  constructor(private readonly selector: string) {
    this.box.setAttribute("aria-hidden", "true");
    this.box.dataset.tourLight = "";
    this.box.style.pointerEvents = "none";
    document.body.appendChild(this.box);
  }

  /** Lays the box, and scrolls to it when asked, or while the reader hasn't scrolled since. The card's top comes back. */
  lay({ card = this.card, scroll = false }: { card?: number; scroll?: boolean } = {}): number | null {
    const part = partOf(this.selector);
    if (!part) return null;
    this.card = card;
    const r = part.getBoundingClientRect();
    const fixed = staysPut(part);
    const place = placeStop({
      screen: window.innerHeight,
      header: document.querySelector(".app-header")?.getBoundingClientRect().height ?? 0,
      card,
      part: { top: fixed ? r.top : r.top + window.scrollY, height: r.height, fixed },
      maxScroll: document.documentElement.scrollHeight - window.innerHeight,
      scrollY: window.scrollY,
    });
    Object.assign(this.box.style, {
      position: fixed ? "fixed" : "absolute",
      top: `${fixed ? r.top : r.top + window.scrollY}px`,
      left: `${fixed ? r.left : r.left + window.scrollX}px`,
      width: `${r.width}px`,
      height: `${place.lit}px`,
    });
    const untouched = this.scrolledTo !== null && Math.abs(window.scrollY - this.scrolledTo) < 2;
    if (!fixed && (scroll || untouched) && Math.abs(window.scrollY - place.scrollTo) >= 1) {
      window.scrollTo({ top: place.scrollTo, behavior: "instant" });
    }
    if (scroll || untouched) this.scrolledTo = window.scrollY;
    return place.cardTop;
  }

  remove() {
    this.box.remove();
  }
}

/**
 * The tour of a page, one part lit at a time with a card that says what it's for. On a phone the card sits at the foot of
 * the screen with the lit part above it; wider, beside the part. The card is never on the part (tourPlacement.ts). It's
 * left with its close button, "Skip" on the first stop, or Escape; a tap on the dimmed page does nothing, since one
 * stray tap used to end it.
 */
export function OnboardingTour({
  active,
  tourPhase,
  phases = TOUR_PHASES,
  onPhaseComplete,
  onTourSkip,
}: OnboardingTourProps) {
  const router = useRouter();
  const pathname = usePathname();
  const driverRef = useRef<ReturnType<typeof driver> | null>(null);
  const hasStartedPhase = useRef<string | null>(null);
  const leftPhase = useRef<string | null>(null);
  const tourCompletedRef = useRef(false);

  // Reset completed flag when tour goes from inactive to active (restart scenario)
  useEffect(() => {
    if (active) {
      tourCompletedRef.current = false;
    }
  }, [active]);

  const cleanup = useCallback(() => {
    if (driverRef.current) {
      driverRef.current.destroy();
      driverRef.current = null;
    }
  }, []);

  // Start Driver.js for the current phase when we’re on the right page
  useEffect(() => {
    if (!active || tourPhase === null) return;
    if (tourCompletedRef.current) return;

    const phaseConfig = phases.find((p) => p.phase === tourPhase);
    if (!phaseConfig) return;

    // Check if we’re on the right page for this phase
    if (pathname !== phaseConfig.page) {
      // Shown already, so the reader has left the page themselves (the Back button): it waits for them there.
      if (hasStartedPhase.current === tourPhase) {
        cleanup();
        hasStartedPhase.current = null;
        leftPhase.current = tourPhase;
      }
      if (leftPhase.current === tourPhase) return;
      pushWithProgress(router, phaseConfig.page);
      return;
    }

    // Don’t re-start the same phase
    if (hasStartedPhase.current === tourPhase) return;
    hasStartedPhase.current = tourPhase;

    // Wait for the page's parts. The figures arrive after the page does, so once one part is here the others get three
    // more seconds; a part still missing then is left out. A page that never shows any gets its first stop in the middle
    // of the screen: it had been skipped in silence, which looked like the tour moving on by itself (Oct 26 2026).
    let attempts = 0;
    let firstSeen: number | null = null;
    const pollInterval = 250;
    const maxAttempts = 40; // 10 seconds
    const waitForRest = 12; // 3 seconds
    // Whether this run's poll ended (the phase showed, or moved on): only then is the phase "started" for good.
    let settled = false;

    const pollTimer = setInterval(() => {
      attempts++;
      const here = phaseConfig.steps.filter((step) => partOf(step.element) !== null);
      if (here.length > 0 && firstSeen === null) firstSeen = attempts;
      const complete = here.length === phaseConfig.steps.length;
      if (!complete && (firstSeen === null ? attempts < maxAttempts : attempts < firstSeen + waitForRest)) return;

      settled = true;
      clearInterval(pollTimer);
      cleanup();

      const isMobile = window.innerWidth < PHONE;
      const lights = new Map<number, StopLight>();
      const steps: DriveStep[] = here.map((step, i) => {
        const light = new StopLight(step.element);
        lights.set(i, light);
        light.lay();
        return {
          element: () => light.box,
          onHighlightStarted: () => void light.lay({ scroll: true }),
          popover: { title: step.title, description: step.description, side: "bottom" as const, align: "start" as const },
        };
      });
      if (steps.length === 0) {
        const first = phaseConfig.steps[0];
        if (!first) {
          onPhaseComplete();
          return;
        }
        console.warn(`[OnboardingTour] Phase "${tourPhase}": no target on the page, showing its first step centred`);
        steps.push({ popover: { title: first.title, description: first.description } });
      }
      const isLastPhase = phases.findIndex((p) => p.phase === tourPhase) === phases.length - 1;

      // Whether the reader finished the phase, or left it (the close button, Skip, Escape).
      let completedNormally = false;
      // The stop whose card has been measured: its part is scrolled to once, with the card's real height.
      let measured: number | null = null;
      const settle = () => {
        lights.get(driverObj.getActiveIndex() ?? -1)?.lay();
        driverObj.refresh();
      };
      const grown = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(settle);

      const driverObj = driver({
        showProgress: true,
        animate: !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
        allowClose: true,
        overlayClickBehavior: "none",
        scrollIntoView: false,
        overlayColor: "rgba(0, 0, 0, 0.6)",
        stagePadding: isMobile ? 4 : 10,
        stageRadius: 0,
        popoverClass: "neo-popover",
        // Cloudflare's check can open during the tour; under the tour's dimming it couldn't be answered or closed.
        allowedElements: "[data-clearance-panel]",
        progressText: "{{current}} of {{total}}",
        nextBtnText: "Next",
        prevBtnText: "Back",
        closeBtnLabel: "Skip the tour",
        doneBtnText: isLastPhase ? "Done" : "Continue",
        onPopoverRender: (popover, { index }) => {
          // Nothing to go back to on the first stop, so its second button leaves the tour.
          if (index !== 0 || steps.length < 2) return;
          const leave = document.createElement("button");
          leave.type = "button";
          leave.className = "tour-skip";
          leave.textContent = "Skip";
          leave.addEventListener("click", () => popover.closeButton.click());
          popover.previousButton.style.display = "none";
          popover.footerButtons.insertBefore(leave, popover.nextButton);
        },
        onPopoverPositioned: ({ wrapper }, { index }) => {
          const light = index === undefined ? undefined : lights.get(index);
          if (!light) return;
          if (isMobile) Object.assign(wrapper.style, { left: `${TOUR_GAP}px`, right: `${TOUR_GAP}px`, width: "auto", maxWidth: "none" });
          const fresh = measured !== index;
          measured = index ?? null;
          const cardTop = light.lay({ card: wrapper.offsetHeight, scroll: fresh });
          if (isMobile && cardTop !== null) Object.assign(wrapper.style, { top: `${cardTop}px`, bottom: "auto" });
          wrapper.toggleAttribute("data-docked", isMobile);
        },
        onNextClick: () => {
          // If this is the last step and user clicked Done/Continue, mark as completed
          if (!driverObj.hasNextStep()) {
            completedNormally = true;
          }
          driverObj.moveNext();
        },
        onDestroyStarted: () => {
          driverObj.destroy();
          driverRef.current = null;
          if (completedNormally) {
            onPhaseComplete();
          } else {
            tourCompletedRef.current = true;
            onTourSkip();
          }
        },
        onDestroyed: () => {
          grown?.disconnect();
          for (const light of lights.values()) light.remove();
        },
        steps,
      });

      driverRef.current = driverObj;
      driverObj.drive();
      // Figures that arrive during the tour push the parts below them down: the light follows.
      grown?.observe(document.body);
    }, pollInterval);

    return () => {
      clearInterval(pollTimer);
      // A phase that already showed is never started twice. One whose poll this cleanup cut short (React's development
      // double run, or a dependency that changed while the page loaded) is started again by the next run: holding it
      // as started had left the tour waiting forever under `next dev`.
      if (!settled && hasStartedPhase.current === tourPhase) hasStartedPhase.current = null;
    };
  }, [active, tourPhase, phases, pathname, router, cleanup, onPhaseComplete, onTourSkip]);

  // Cleanup on unmount
  useEffect(() => {
    return cleanup;
  }, [cleanup]);

  return null;
}
