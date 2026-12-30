import type { ReactNode } from "react";

/**
 * A page's loading outline, never shorter than the screen: what follows the page (its next step, the footer) starts out
 * of sight, so it isn't seen there and then pushed away when the page arrives.
 */
export function LoadingPage({ children }: { children: ReactNode }) {
  return <div className="min-h-svh">{children}</div>;
}
