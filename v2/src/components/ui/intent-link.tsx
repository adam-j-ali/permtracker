"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * A link that pre-loads its page once a reader shows intent: the pointer over
 * it, a touch, or keyboard focus. It's the site's link for rows, chips,
 * filters, tiles, pagers, cards, "related" lists, breadcrumbs, notes and
 * footers: a plain `<Link>` pre-loads the moment it scrolls into view, and a
 * page shows dozens at once, each one a whole page for the server to answer.
 * Next has no hover-only setting (`prefetch={false}` turns hover off too), so
 * this is the pattern its docs give: pre-loading stays off until the first sign
 * of intent, then it's the default again. A plain `<Link>` is for the page's
 * one next step (the button or box it's built to send people to) and for a
 * link in the middle of an article's sentence. `scripts/phone_sweep.mjs`
 * counts what a page pre-loads at the deploy.
 */
export function IntentLink({ prefetch, onMouseEnter, onTouchStart, onFocus, ...rest }: ComponentProps<typeof Link>) {
  const [armed, setArmed] = useState(false);
  return (
    <Link
      {...rest}
      prefetch={armed ? (prefetch ?? null) : false}
      onMouseEnter={(e) => {
        setArmed(true);
        onMouseEnter?.(e);
      }}
      onTouchStart={(e) => {
        setArmed(true);
        onTouchStart?.(e);
      }}
      onFocus={(e) => {
        setArmed(true);
        onFocus?.(e);
      }}
    />
  );
}
