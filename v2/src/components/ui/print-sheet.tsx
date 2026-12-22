"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Print one sheet instead of the page. `print()` puts the sheet at the end of the body and opens the browser's print
 * dialog; globals.css prints a body holding one as the sheet alone. On screen it's never shown, and it's taken away
 * once the dialog closes (a phone says so while its preview is still being drawn, so it waits a moment).
 */
export function usePrintSheet(sheet: () => ReactNode): { print: () => void; sheet: ReactNode } {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    let gone: ReturnType<typeof setTimeout> | undefined;
    const done = () => {
      gone = setTimeout(() => setOpen(false), 2000);
    };
    window.addEventListener("afterprint", done);
    // After the menu it was picked from has closed and handed its focus back.
    const start = setTimeout(() => window.print(), 150);
    return () => {
      window.removeEventListener("afterprint", done);
      clearTimeout(start);
      clearTimeout(gone);
    };
  }, [open]);
  return {
    print: useCallback(() => setOpen(true), []),
    sheet: open ? createPortal(<div className="print-sheet" data-testid="print-sheet">{sheet()}</div>, document.body) : null,
  };
}
