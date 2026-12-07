"use client";

import { CircleNotchIcon } from "@phosphor-icons/react";

import { cn } from "@/lib/utils";

/**
 * A spinner inside a search form's button, shown while the form's page is on its way: NavigationProgress marks the
 * form data-submitting once a submit has waited past its first 150ms, and clears it when the page arrives. The form
 * carries the `group/form` class. Still under reduced motion; hidden from screen readers, which hear the bar's own
 * "Loading the page" when the wait is long.
 */
export function SubmitSpinner({ className, size = 18 }: { className?: string; size?: number }) {
  return (
    <CircleNotchIcon
      size={size}
      aria-hidden="true"
      className={cn("hidden shrink-0 animate-spin motion-reduce:animate-none group-data-[submitting]/form:inline-block", className)}
    />
  );
}
