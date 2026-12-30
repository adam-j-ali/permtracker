"use client";

/**
 * Shares the case-independent estimate corpus down the signed-in app's client
 * tree.
 *
 * The corpus is a `server-only` read of the public mirror (see
 * `src/lib/db/appCaseCorpus.ts`), so each route that shows estimates loads it
 * in its server component and wraps its client content in this provider. The
 * case card is deep inside the cases list, so a context beats drilling the blob
 * through every list component. A component with no provider above it reads
 * null and renders its own "estimate unavailable" state rather than throwing.
 *
 * @module
 */

import { createContext, use, useContext, type ReactNode } from "react";

import type { AppCaseCorpus } from "@/lib/db/appCaseCorpus";

const CaseCorpusContext = createContext<AppCaseCorpus | null>(null);

/**
 * `corpus` may still be on its way (CaseCorpus's `stream`): the Suspense above, the route's loading boundary, shows the
 * page's skeleton meanwhile.
 */
export function CaseCorpusProvider({
  corpus: given,
  children,
}: {
  corpus: AppCaseCorpus | null | PromiseLike<AppCaseCorpus | null>;
  children: ReactNode;
}) {
  const corpus = given && "then" in given ? use(given) : given;
  return <CaseCorpusContext.Provider value={corpus}>{children}</CaseCorpusContext.Provider>;
}

/** The shared corpus, or null when none was provided (render an absence, never throw). */
export function useCaseCorpus(): AppCaseCorpus | null {
  return useContext(CaseCorpusContext);
}
