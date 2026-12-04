// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";

/**
 * A section held below the fold, waiting to rise, prints in full: a print or "save as PDF" from the top of the page
 * had left blank gaps where the held sections were, since a paused animation's first frame (opacity 0) applies in
 * print too.
 *
 * And a held section always arrives. A section many screens tall can never show 5% of itself on a phone's screen, so
 * an observer waiting for 5% never played it and the reader scrolled into a blank page until a refresh (the step
 * layout's pictures section on /uscis-receipt-blocks, Dec 4 2026). A tall section isn't held as a whole: the sections
 * inside it are, and each plays the moment any part of it reaches the screen.
 */
vi.mock("next/navigation", () => ({ usePathname: () => "/tools/green-card-timeline" }));

const { AutoReveal } = await import("../auto-reveal");

const animations: { el: Element; finish: ReturnType<typeof vi.fn>; play: ReturnType<typeof vi.fn> }[] = [];
let observerOptions: IntersectionObserverInit | undefined;
let observed: Element[] = [];
let deliver: ((entries: Partial<IntersectionObserverEntry>[]) => void) | undefined;
const realAnimate = Element.prototype.animate;
const realRect = Element.prototype.getBoundingClientRect;

beforeEach(() => {
  animations.length = 0;
  observed = [];
  observerOptions = undefined;
  deliver = undefined;
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as never;
  window.IntersectionObserver = class {
    constructor(cb: (entries: Partial<IntersectionObserverEntry>[]) => void, options?: IntersectionObserverInit) {
      deliver = cb;
      observerOptions = options;
    }
    observe(el: Element) {
      observed.push(el);
    }
    unobserve() {}
    disconnect() {}
  } as never;
  Element.prototype.animate = function (this: Element) {
    const a = { el: this, pause: vi.fn(), play: vi.fn(), finish: vi.fn(), cancel: vi.fn() };
    animations.push(a);
    return a as never;
  } as never;
  // Every section sits below the first screen.
  Element.prototype.getBoundingClientRect = () => ({ top: 5000 }) as DOMRect;
});

afterEach(() => {
  Element.prototype.animate = realAnimate;
  Element.prototype.getBoundingClientRect = realRect;
});

describe("AutoReveal and print", () => {
  it("shows every held section before the page prints", () => {
    // Arrange
    render(
      <>
        <main>
          <section>The plan</section>
          <section>The costs</section>
        </main>
        <AutoReveal />
      </>,
    );
    expect(animations).toHaveLength(2);
    // Act
    window.dispatchEvent(new Event("beforeprint"));
    // Assert
    for (const a of animations) expect(a.finish).toHaveBeenCalled();
  });
});

describe("AutoReveal never leaves a section blank", () => {
  it("holds the sections inside a section taller than the screen, never the tall one itself", () => {
    // Arrange: the outer section is 20 screens tall on a phone; the two inside it are a screen or less each.
    window.innerHeight = 800;
    Element.prototype.getBoundingClientRect = function (this: Element) {
      const tall = (this as HTMLElement).id === "pictures";
      return { top: 5000, height: tall ? 16000 : 600 } as DOMRect;
    };
    // Act
    render(
      <>
        <main>
          <section id="pictures">
            <section id="moved">What moved</section>
            <section id="wait">How long</section>
          </section>
        </main>
        <AutoReveal />
      </>,
    );
    // Assert
    expect(observed.map((el) => el.id)).toEqual(["moved", "wait"]);
    expect(animations.map((a) => a.el.id)).toEqual(["moved", "wait"]);
  });

  it("plays a held section as soon as any part of it is on screen", () => {
    // Arrange
    render(
      <>
        <main>
          <section id="costs">The costs</section>
        </main>
        <AutoReveal />
      </>,
    );
    // Assert: no share of the section is required, only that it has reached the screen.
    const threshold = observerOptions?.threshold ?? 0;
    expect(Array.isArray(threshold) ? Math.min(...threshold) : threshold).toBe(0);
    // Act: a sliver of it arrives.
    deliver?.([{ target: observed[0], isIntersecting: true, intersectionRatio: 0.001 }]);
    // Assert
    expect(animations[0]?.play).toHaveBeenCalled();
  });
});
