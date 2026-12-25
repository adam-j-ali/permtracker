/**
 * What the assistant may know of the page someone is on. An allowlist, applied where the page leaves the browser and
 * again where the server reads it (a tab opened earlier sends more), so a field added to the page's own state never
 * reaches an AI provider by itself.
 */

/**
 * Whether it may also know, on the Cases page, the words in the search box, the filters picked and which cases are showing
 * or ticked. Off until the Privacy Policy's "AI Chat Assistant" names them (policy-covers-switches.test.ts).
 */
export const CASE_LIST_CONTEXT_OPEN = false as boolean;

const PAGE = ["path", "pageType", "timestamp", "currentCaseId"] as const;
const CASE_LIST = ["filters", "pagination", "visibleCaseIds", "selectedCaseIds"] as const;

export function pageForAssistant<T extends object>(page: T | undefined): Partial<T> | undefined {
  if (!page) return undefined;
  const given = page as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of [...PAGE, ...(CASE_LIST_CONTEXT_OPEN ? CASE_LIST : [])]) {
    if (given[key] !== undefined && given[key] !== null) out[key] = given[key];
  }
  // The address alone: what follows a "?" can hold the search words.
  if (typeof out.path === "string") out.path = out.path.split(/[?#]/)[0];
  return out as Partial<T>;
}

/** How a change to several cases names them. */
export const WHICH_CASES = CASE_LIST_CONTEXT_OPEN ? 'for "the selected cases", selectedCaseIds from getPageContext' : "from queryCases";
