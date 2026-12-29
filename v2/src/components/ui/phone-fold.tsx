"use client";

/**
 * A group of links folded shut on a phone and open from 640px up.
 *
 * It's served open, so every link is in the HTML, search engines read it and a reader without scripts sees it; on a
 * narrow screen a script closes it as the page arrives (lib/foldStart.ts), and it follows the screen when it turns. From 640px up the summary is a
 * plain heading: no caret, no click, not a tab stop. `shutOn` shuts it at every width (a long record low on a page), or
 * from 640px up alone.
 *
 * Open on a phone, its title is an ink bar that stays in view and a button closes it from its end, so a reader always
 * knows which part they're in and where it stops. `plain` leaves both out, for a short list of links (the footer's).
 */

import { useEffect, useRef, type ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { foldAtStart } from "@/lib/foldStart";
import { cn } from "@/lib/utils";

import { FoldClose } from "./fold-close";

/** Where a group starts shut: below the width (a phone), from it up (a computer), or at every width. */
export type ShutOn = "phone" | "wide" | "both";

/** The width that parts a phone from a computer (Tailwind's `sm`, `md` for a wide table, or `lg` for a list that turns into columns), with the classes for a group that stands open above it. */
const WIDE = {
  sm: { query: "(min-width: 640px)", summary: "sm:pointer-events-none sm:min-h-0 sm:cursor-default", hide: "sm:hidden" },
  md: { query: "(min-width: 768px)", summary: "md:pointer-events-none md:min-h-0 md:cursor-default", hide: "md:hidden" },
  lg: { query: "(min-width: 1024px)", summary: "lg:pointer-events-none lg:min-h-0 lg:cursor-default", hide: "lg:hidden" },
} as const;

/** The same classes for a group that stands open below the width. */
const NARROW = {
  sm: { summary: "max-sm:pointer-events-none max-sm:min-h-0 max-sm:cursor-default", hide: "max-sm:hidden" },
  md: { summary: "max-md:pointer-events-none max-md:min-h-0 max-md:cursor-default", hide: "max-md:hidden" },
  lg: { summary: "max-lg:pointer-events-none max-lg:min-h-0 max-lg:cursor-default", hide: "max-lg:hidden" },
} as const;

export function PhoneFold({
  title,
  children,
  className,
  phoneOnly = false,
  shutOn = "phone",
  anchored = false,
  until = "sm",
  plain = false,
  row = false,
}: {
  title: ReactNode;
  children: ReactNode;
  className?: string;
  /** For a title that's only a handle (no heading to show): where the group stands open the summary is gone altogether. */
  phoneOnly?: boolean;
  /** Where it starts shut. */
  shutOn?: ShutOn;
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
  /** The classes of the side the group stands open on; none when it folds everywhere. */
  const still = shutOn === "phone" ? WIDE[until] : shutOn === "wide" ? NARROW[until] : null;
  useEffect(() => {
    const wide = window.matchMedia(WIDE[until].query);
    const turned = () => follow(false);
    // A page that arrived as HTML was settled as it arrived (FOLD_BOOT): a reader's tap since then stands.
    const follow = (keep: boolean) => {
      const fold = ref.current;
      if (!fold) return;
      const shuts = foldAtStart(fold, keep);
      const summary = fold.querySelector("summary");
      if (!shuts) summary?.setAttribute("tabindex", "-1");
      else summary?.removeAttribute("tabindex");
      // The bar and the closing button are for a fold that folds: a width that stands open, and a page before its scripts, have neither.
      fold.classList.toggle("fold-live", shuts && !plain);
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
    follow(ref.current?.hasAttribute("data-settled") ?? false);
    reveal();
    // Folds above the linked part shut after the browser has already jumped, which moves the part up past the screen: the
    // jump is made again once every fold has settled.
    const linked = document.getElementById(window.location.hash.slice(1));
    const own = ref.current;
    const holds = linked && own && (own.contains(linked) || (anchored && linked.contains(own)));
    // A fold drawn late (a part the browser renders) can shut above the linked part after the jump and pull it off the top.
    const above = linked && own && !own.open && Boolean(own.compareDocumentPosition(linked) & Node.DOCUMENT_POSITION_FOLLOWING);
    const again =
      holds || above
        ? requestAnimationFrame(() => {
            if (holds || linked.getBoundingClientRect().top < 0) linked.scrollIntoView?.();
          })
        : null;
    wide.addEventListener("change", turned);
    window.addEventListener("hashchange", reveal);
    document.addEventListener("click", clicked);
    return () => {
      if (again !== null) cancelAnimationFrame(again);
      wide.removeEventListener("change", turned);
      window.removeEventListener("hashchange", reveal);
      document.removeEventListener("click", clicked);
    };
  }, [anchored, until, plain, shutOn]);

  return (
    <details
      ref={ref}
      open
      data-shut={shutOn}
      data-wide={WIDE[until].query}
      data-anchored={anchored ? "" : undefined}
      // FOLD_BOOT shuts it before React arrives: that's no mismatch.
      suppressHydrationWarning
      className={cn(
        "group/phonefold",
        row && "fold-row max-sm:mt-3 max-sm:[&>summary]:py-2 max-sm:[&>summary_h2]:text-lg",
        row && shutOn === "phone" && "fold-part",
        className,
      )}
    >
      <summary
        className={cn(
          "flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden",
          still?.summary,
          phoneOnly && still?.hide,
        )}
      >
        {title}{" "}
        <CaretDownIcon
          weight="bold"
          aria-hidden="true"
          className={cn("fold-caret size-5 shrink-0 text-muted-foreground", still?.hide)}
        />
      </summary>{" "}
      {children}
      {plain ? null : <FoldClose className={still?.hide} />}
    </details>
  );
}
