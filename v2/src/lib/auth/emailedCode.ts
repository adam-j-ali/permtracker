/**
 * The code a button in an email brings after the `#` (convex/lib/codeLink.ts).
 *
 * EMAILED_CODE_BOOT runs first in the root layout's <head>, before the bundle and before any analytics script: it moves
 * the code from the address to this page's memory, so nothing that reads the address (analytics, error reports, a link
 * built from it, the browser's history) can carry it. The page that wants it takes it once.
 */
import type { CodeUse } from "@convex/lib/codeLink";
import { CODE_LENGTH } from "@/lib/auth/signup-validation";

const HOLDER = "__ptEmailedCode";
const IN_HASH = `#(code|reset-code|email-code)=([A-Za-z0-9]{${CODE_LENGTH}})`;

/** Plain ES5, no imports, silent where anything is refused. */
export const EMAILED_CODE_BOOT = `(function(){try{var m=/^${IN_HASH}$/.exec(location.hash);if(!m)return;window.${HOLDER}={use:m[1],code:m[2]};history.replaceState(history.state,"",location.pathname+location.search)}catch(e){}})();`;

/** The code this page was opened with for `use`, once; null when there's none. One for another page stays. */
export function takeEmailedCode(use: CodeUse): string | null {
  if (typeof window === "undefined") return null;
  const holder = window as unknown as Record<string, { use: string; code: string } | undefined>;
  const held = holder[HOLDER];
  if (held?.use !== use) return null;
  delete holder[HOLDER];
  return held.code;
}
