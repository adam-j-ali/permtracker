"use client";

import { useEffect } from "react";

/** How many open covers are holding the page still: the last one to close lets it go. */
let holders = 0;

/** Holds the page still while `open`: for a panel or a dialog that covers it and isn't a Radix one (globals.css, data-page-locked). */
export function useLockPageScroll(open: boolean) {
  useEffect(() => {
    if (!open) return;
    holders += 1;
    document.documentElement.setAttribute("data-page-locked", "");
    return () => {
      holders -= 1;
      if (holders === 0) document.documentElement.removeAttribute("data-page-locked");
    };
  }, [open]);
}
