"use client";

/**
 * A group of links folded shut on a phone and open from 640px up.
 *
 * It's served open, so every link is in the HTML, search engines read it and a reader without scripts sees it; on a
 * narrow screen it closes once the page is live, and follows the screen when it turns. From 640px up the summary is a
 * plain heading: no caret, no click, not a tab stop.
 */

import { useEffect, useRef, type ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { cn } from "@/lib/utils";

/** The width from which every group stands open (Tailwind's `sm`). */
const WIDE = "(min-width: 640px)";

export function PhoneFold({ title, children, className }: { title: ReactNode; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const wide = window.matchMedia(WIDE);
    const follow = () => {
      const fold = ref.current;
      if (!fold) return;
      fold.open = wide.matches;
      const summary = fold.querySelector("summary");
      if (wide.matches) summary?.setAttribute("tabindex", "-1");
      else summary?.removeAttribute("tabindex");
    };
    follow();
    wide.addEventListener("change", follow);
    return () => wide.removeEventListener("change", follow);
  }, []);

  return (
    <details ref={ref} open className={cn("group/phonefold", className)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:pointer-events-none sm:min-h-0 sm:cursor-default [&::-webkit-details-marker]:hidden">
        {title}{" "}
        <CaretDownIcon
          weight="bold"
          aria-hidden="true"
          className="size-5 shrink-0 text-muted-foreground transition-transform duration-200 group-open/phonefold:rotate-180 motion-reduce:transition-none sm:hidden"
        />
      </summary>{" "}
      {children}
    </details>
  );
}
