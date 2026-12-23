import type { ReactNode } from "react";

import { CameFrom } from "@/components/analytics/CameFrom";

/**
 * Cloudflare's browser check stands in front of a case lookup here, which hides the site a visitor came from. In the
 * layout, so the mark is in the page's first bytes while the lookup is still running; the page renders on every
 * request already.
 */
export default function PermCaseStatusLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <CameFrom />
      {children}
    </>
  );
}
