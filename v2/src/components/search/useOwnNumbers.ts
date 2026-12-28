"use client";

/**
 * A signed-in person's own numbers for a box on a public page (src/lib/search/ownNumbers.ts). Kept apart from the
 * bulletin's line pickers (OwnLines.tsx), so every box that offers numbers carries only this much.
 */

import * as React from "react";

import { loadOwnNumbers, type OwnNumbers } from "@/lib/search/ownNumbers";

/** The group's name above a person's own case numbers or bulletin lines. */
export const OWN_CASES_HEADING = "Your cases";
/** The group's name above a person's own receipts, in a box that takes only receipts. */
export const OWN_RECEIPTS_HEADING = "Your receipts";

/**
 * On every pressable thing that prints a person's own number, label, employer, name or recent search on a public page:
 * analytics reads no click inside it (a click's text is kept on public pages, numbers and addresses aside).
 */
export const OWN_CLICK_UNREAD = "ph-no-capture";

/** Which of the person's own numbers a box offers. */
export type OwnKind = "cases" | "receipts" | "all";

/** The numbers of one kind, cases first; none while they aren't known. */
export function ownNumbersOfKind(numbers: OwnNumbers | null, own: OwnKind): OwnNumbers["cases"] {
  if (!numbers) return [];
  if (own === "cases") return numbers.cases;
  if (own === "receipts") return numbers.receipts;
  return [...numbers.cases, ...numbers.receipts];
}

/** The person's own numbers once `active` turns true (after the page has loaded); null signed out or until then. */
export function useOwnNumbers(active = true): OwnNumbers | null {
  const [numbers, setNumbers] = React.useState<OwnNumbers | null>(null);
  React.useEffect(() => {
    if (!active) return;
    let live = true;
    void loadOwnNumbers().then((n) => {
      if (live) setNumbers(n);
    });
    return () => {
      live = false;
    };
  }, [active]);
  return numbers;
}
