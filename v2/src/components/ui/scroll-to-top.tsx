"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpIcon } from "@phosphor-icons/react";

/**
 * ScrollToTop, neobrutalist square button, fixed bottom-right.
 *
 * No animation library: it's on every public page and shows only after a long
 * scroll, so it mustn't cost a page its start. State changes on the visibility
 * threshold alone; the progress line is written straight to the path.
 *
 * IT SITS AT `z-[60]`, the house layer for bottom-fixed chrome, alongside
 * SelectionBar, ChatWidget and ReadingProgress. It does not collide with the
 * chat button, which sits at `bottom-20` (80px) while this one spans 24px to
 * 68px, and it stays below the search palette at `z-[100]`.
 *
 * It shipped at `z-50` against a footer that was ALSO `z-50`, and at an equal
 * z-index the later element in DOM order wins - the footer is rendered after
 * this button in `(site)/layout.tsx`. So the footer covered it at the bottom
 * of every long page, exactly where a back-to-top control is reached for.
 * The footer is `z-10` now (see Footer.tsx), which is the real fix; this
 * button keeps `z-[60]` on its own merits, not to escape the footer.
 */
/** Past this many pixels down the page there's a top worth going back to. */
const SHOW_PAST = 900;
/** How far back up counts as turning back, so a thumb's wobble doesn't flash it. */
const TURN_BACK = 60;

export function ScrollToTop() {
  // Null until the first time it comes up: nothing is in the server's HTML, and afterwards it stays to fade out.
  const [visible, setVisible] = useState<boolean | null>(null);
  const visibleRef = useRef(false);
  const turnedAt = useRef(0);
  const lastY = useRef(0);
  const line = useRef<SVGPathElement>(null);

  // How far down the page, drawn on the border. Measured only while it shows: reading the page's height costs a layout.
  function draw() {
    if (!visibleRef.current) return;
    const room = document.documentElement.scrollHeight - window.innerHeight;
    const share = room > 0 ? Math.min(1, Math.max(0, window.scrollY / room)) : 0;
    line.current?.setAttribute("stroke-dashoffset", String(1 - share));
  }

  // It comes up when a reader turns back up the page, and goes while they read down it: standing in the corner the
  // whole way, it covered words, chevrons and row links on a phone.
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      const up = y < lastY.current;
      if (!up) turnedAt.current = y;
      lastY.current = y;
      const show = y > SHOW_PAST && (up ? visibleRef.current || turnedAt.current - y > TURN_BACK : false);
      if (show !== visibleRef.current) {
        visibleRef.current = show;
        setVisible(show);
      }
      draw();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(draw, [visible]);

  if (visible === null) return null;
  return (
    <div
      className={`fixed bottom-[calc(1.5rem_+_env(safe-area-inset-bottom,0px))] right-[calc(1.5rem_+_env(safe-area-inset-right,0px))] z-[60] transition-[opacity,translate,visibility] duration-200 motion-reduce:translate-y-0 ${
        visible ? "visible translate-y-0 opacity-100 starting:translate-y-2.5 starting:opacity-0" : "invisible translate-y-2.5 opacity-0"
      }`}
    >
      <button
        type="button"
        onClick={() =>
          window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
        }
        className="relative flex h-11 w-11 cursor-pointer items-center justify-center border-2 border-border bg-background shadow-hard transition-[transform,box-shadow] duration-150 motion-safe:hover:-translate-y-px hover:shadow-hard-lg motion-safe:active:translate-x-px motion-safe:active:translate-y-px active:shadow-none"
        aria-label="Back to top"
      >
        <svg
          className="pointer-events-none absolute -inset-[3px] h-11 w-11"
          viewBox="0 0 44 44"
          fill="none"
          aria-hidden="true"
        >
          {/* Top centre, clockwise, back to top centre, measured as 1 so the dash is the share scrolled. The frame
              itself fills with lime: the stroke sits on the centre line of the 2px border. */}
          <path
            ref={line}
            d="M22 1.5 L42.5 1.5 L42.5 42.5 L1.5 42.5 L1.5 1.5 L22 1.5"
            stroke="var(--primary)"
            strokeWidth="3"
            strokeLinecap="butt"
            pathLength={1}
            strokeDasharray="1 1"
          />
        </svg>
        <ArrowUpIcon className="relative h-4 w-4 text-foreground" />
      </button>
    </div>
  );
}
