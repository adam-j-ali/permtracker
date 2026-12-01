"use client";

import { useEffect } from "react";

/**
 * Bring one element into view when the page opens: a shared link that names a part of a long page (a receipt month
 * on a USCIS form's page) lands on it. A jump, never a glide, so reduced motion has nothing to undo. An address with
 * its own #anchor wins, as the browser already went there.
 */
export function LandOn({ id }: { id: string }) {
  useEffect(() => {
    if (window.location.hash) return;
    document.getElementById(id)?.scrollIntoView({ block: "center" });
  }, [id]);
  return null;
}
