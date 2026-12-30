"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * Sections rise into place as the reader scrolls to them (round 2, Oct 15
 * 2026: "animations, movement, transitions, on scroll").
 *
 * One component in the public layout does it for every page, so no page has
 * to remember to. The server renders everything visible: a crawler, a page
 * without script and a screenshot all read the whole page, and nothing above
 * the fold is ever hidden. After hydration this holds only the sections that
 * start BELOW the screen on the first frame of an animation (16px down,
 * transparent), and an IntersectionObserver plays each one into place once as
 * it arrives. Those sections are off screen when they're held, so no one sees
 * them vanish.
 *
 * An animation, never an attribute or class: a section inside a Suspense
 * boundary may not be hydrated yet when this runs, and React reports any
 * attribute it didn't render as a hydration mismatch (Oct 15 2026: the old
 * `data-reveal` attribute did exactly that on /perm-cases). Once played the
 * animation ends and leaves no transform behind, because a transform on an
 * ancestor would capture position:fixed children.
 *
 * A section with a background of its own (a lime or ink band) keeps it painted and only its contents rise:
 * fading the whole band showed the page's paper where the band would be, so the homepage's lime step divider
 * hung over a blank gap until the closing band caught up (reported Nov 2 2026).
 *
 * A held section always arrives. It plays the moment any part of it reaches the screen, and a section taller than
 * TALL screens is never held as a whole: the sections inside it are held instead, each its own size. A section many
 * screens tall can never show a fixed share of itself on a phone, so waiting for 5% of it left the reader scrolling
 * into a blank page until a refresh (the step layout's pictures section on /uscis-receipt-blocks, Dec 4 2026; the
 * refresh "fixed" it only because the phone reopened the page mid-way, where nothing is held).
 *
 * Off under reduced motion, and a section can opt out with `data-no-reveal`
 * (sticky bars, anything a reader jumps to by anchor).
 */
const TARGETS = "main section, main figure, main [data-reveal-target]";
/** A section taller than this many screens is never held whole; the sections inside it are. */
const TALL = 1.5;

/** Whether a section draws its own background, which fading it would leave as a hole in the page. */
function paintsItself(el: HTMLElement): boolean {
  const cs = getComputedStyle(el);
  const color = cs.backgroundColor;
  const transparent = color === "transparent" || /rgba?\([^)]*,\s*0\)$/.test(color) || /\/\s*0\)$/.test(color);
  return !transparent || cs.backgroundImage !== "none";
}

export function AutoReveal() {
  const pathname = usePathname();

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!("IntersectionObserver" in window)) return;
    // A page opened at an anchor lands mid-page; leave it as it is.
    if (window.location.hash) return;

    const fold = window.innerHeight;
    const picked: HTMLElement[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(TARGETS)) {
      if (el.closest("[data-no-reveal]")) continue;
      // Not drawn until its fold opens, and asking its size would lay out the hidden contents.
      if (el.closest("details:not([open]) > :not(summary)")) continue;
      // The outermost target only: a section inside a revealed section moves with it.
      if (picked.some((p) => p.contains(el))) continue;
      const box = el.getBoundingClientRect();
      if (box.top < fold * 0.92) continue;
      // Too tall to rise as one: leave it shown and let the sections inside it be picked.
      if (box.height > fold * TALL) continue;
      picked.push(el);
    }
    if (picked.length === 0) return;

    const held = new Map<Element, Animation[]>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          for (const rise of held.get(e.target) ?? []) rise.play();
          io.unobserve(e.target);
        }
      },
      // Any part of it on screen, never a share of it: a share a tall section can't show would hold it forever.
      { rootMargin: "0px 0px -8% 0px", threshold: 0 },
    );
    for (const el of picked) {
      // A band keeps its own colour on screen; its contents are what rise.
      const parts = paintsItself(el) ? [...el.children].filter((c): c is HTMLElement => c instanceof HTMLElement) : [el];
      const rises = parts.map((part) => {
        const rise = part.animate(
          [
            { opacity: 0, transform: "translateY(16px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 600, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" },
        );
        rise.pause(); // held on its first frame until the section arrives
        return rise;
      });
      held.set(el, rises);
      io.observe(el);
    }
    // A held section's first frame (opacity 0) applies in print too, so a print or a PDF made from the top of the
    // page had blank gaps. Before printing, every section takes its last frame and the page stops holding any.
    const showAll = () => {
      io.disconnect();
      for (const rises of held.values()) for (const rise of rises) rise.finish();
    };
    window.addEventListener("beforeprint", showAll);
    return () => {
      window.removeEventListener("beforeprint", showAll);
      io.disconnect();
      for (const rises of held.values()) for (const rise of rises) rise.cancel();
    };
  }, [pathname]);

  return null;
}
