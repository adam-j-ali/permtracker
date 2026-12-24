"use client";

/**
 * A group of links folded shut on a phone and open from 640px up.
 *
 * It's served open, so every link is in the HTML, search engines read it and a reader without scripts sees it; on a
 * narrow screen it closes once the page is live, and follows the screen when it turns. From 640px up the summary is a
 * plain heading: no caret, no click, not a tab stop.
 *
 * Open on a phone, its title is an ink bar that stays in view and a button closes it from its end, so a reader always
 * knows which part they're in and where it stops. `plain` leaves both out, for a short list of links (the footer's).
 */

import { useEffect, useRef, type ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { cn } from "@/lib/utils";

import { FoldClose } from "./fold-close";

/** The width from which a group stands open (Tailwind's `sm`, or `md` for a wide table), with the classes that go with it. */
const WIDE = {
  sm: { query: "(min-width: 640px)", summary: "sm:pointer-events-none sm:min-h-0 sm:cursor-default", hide: "sm:hidden" },
  md: { query: "(min-width: 768px)", summary: "md:pointer-events-none md:min-h-0 md:cursor-default", hide: "md:hidden" },
} as const;

export function PhoneFold({
  title,
  children,
  className,
  phoneOnly = false,
  anchored = false,
  until = "sm",
  plain = false,
  row = false,
}: {
  title: ReactNode;
  children: ReactNode;
  className?: string;
  /** For a title that's only a phone's handle (no heading to show): from 640px up the summary is gone altogether. */
  phoneOnly?: boolean;
  /** A link to the part this fold sits in opens it too. */
  anchored?: boolean;
  /** The width from which the group stands open. */
  until?: keyof typeof WIDE;
  /** A short list of links: no bar, no closing button. */
  plain?: boolean;
  /** One of a run of closed parts on a phone: an even bar with its own rule under it, its heading a step smaller. */
  row?: boolean;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const wide = window.matchMedia(WIDE[until].query);
    const follow = () => {
      const fold = ref.current;
      if (!fold) return;
      // A link straight to something inside keeps its group open.
      const target = document.getElementById(window.location.hash.slice(1));
      // An embedded view is the section itself on someone's page: nothing in it starts shut.
      fold.open = wide.matches || window.location.pathname.startsWith("/embed/") || (target !== null && (fold.contains(target) || (anchored && target.contains(fold))));
      const summary = fold.querySelector("summary");
      if (wide.matches) summary?.setAttribute("tabindex", "-1");
      else summary?.removeAttribute("tabindex");
      // The bar and the closing button are for a fold that folds: a wide screen, and a page before its scripts, have neither.
      fold.classList.toggle("fold-live", !wide.matches && !plain);
    };
    // A link to something inside a shut group opens it and lands on it.
    const show = (id: string) => {
      const fold = ref.current;
      const target = id ? document.getElementById(id) : null;
      if (!fold || !target || fold.open || !(fold.contains(target) || (anchored && target.contains(fold)))) return;
      fold.open = true;
      target.scrollIntoView?.();
    };
    const reveal = () => show(window.location.hash.slice(1));
    // The app's own links change the address with no hashchange, so a click on one is read as it happens.
    const clicked = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href*='#']") : null;
      if (link && link.origin === window.location.origin && link.pathname === window.location.pathname) show(link.hash.slice(1));
    };
    follow();
    wide.addEventListener("change", follow);
    window.addEventListener("hashchange", reveal);
    document.addEventListener("click", clicked);
    return () => {
      wide.removeEventListener("change", follow);
      window.removeEventListener("hashchange", reveal);
      document.removeEventListener("click", clicked);
    };
  }, [anchored, until, plain]);

  return (
    <details
      ref={ref}
      open
      className={cn(
        "group/phonefold",
        row && "max-sm:mt-3 max-sm:border-b-2 max-sm:border-border max-sm:[&>summary]:py-2 max-sm:[&>summary_h2]:text-lg",
        className,
      )}
    >
      <summary
        className={cn(
          "flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden",
          WIDE[until].summary,
          phoneOnly && WIDE[until].hide,
        )}
      >
        {title}{" "}
        <CaretDownIcon
          weight="bold"
          aria-hidden="true"
          className={cn("size-5 shrink-0 text-muted-foreground group-open/phonefold:rotate-180 transition-transform duration-200 motion-reduce:transition-none", WIDE[until].hide)}
        />
      </summary>{" "}
      {children}
      {plain ? null : <FoldClose className={WIDE[until].hide} />}
    </details>
  );
}
