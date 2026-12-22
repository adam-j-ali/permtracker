"use client";

import { createContext, createElement, Suspense, useContext, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * useSearchParams for the public data tools, with a way to render them with
 * NO parameters in a Suspense fallback.
 *
 * On a prerendered page `useSearchParams()` bails the nearest Suspense boundary
 * out to client rendering, so the prerendered HTML holds only the fallback.
 * Seven tools shipped a one-line "Loading…" there, and the whole tool, often
 * several hundred pixels tall, appeared after hydration and pushed everything
 * below it down. The fix is to make the fallback the tool itself, rendered
 * the way it looks with an empty query string:
 *
 *     <Suspense fallback={<WithoutSearchParams><Tool {...p} /></WithoutSearchParams>}>
 *       <Tool {...p} />
 *     </Suspense>
 *
 * Inside WithoutSearchParams this hook returns empty parameters and never
 * calls useSearchParams, so nothing bails out and the server renders the full
 * default tool. On the client React renders the real one in its place. With
 * no parameters in the URL, which is almost every visit, the two are the same
 * markup and nothing moves. With parameters, the view changes once, the way
 * any filter change does.
 */
const EMPTY = new URLSearchParams();
const Frozen = createContext<URLSearchParams | null>(null);

export function WithoutSearchParams({ children }: { children: ReactNode }) {
  return createElement(Frozen.Provider, { value: EMPTY }, children);
}

export function useUrlSearchParams(): URLSearchParams {
  const frozen = useContext(Frozen);
  // A conditional hook, deliberately and safely: whether an instance sits
  // under WithoutSearchParams never changes for the life of that instance, so
  // each instance calls the same hooks in the same order on every render.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return frozen ?? useSearchParams();
}

/**
 * Whether this instance is the stand-in drawn without parameters (WithoutSearchParams). A tool that writes its view
 * back to the address skips the write there: the stand-in sees no parameters, and writing that view would wipe the
 * ones the address holds before the real tool reads them.
 */
export function useParamsFrozen(): boolean {
  return useContext(Frozen) !== null;
}

/**
 * The boundary those tools need, with the tool itself as its fallback. Takes
 * the tool once; renders it twice (fallback without parameters, content with).
 */
export function SearchParamsBoundary({ children }: { children: ReactNode }) {
  return createElement(
    Suspense,
    { fallback: createElement(WithoutSearchParams, null, children) },
    children,
  );
}

/**
 * Write a patch to the address without scrolling: a key set to null or "" leaves it, the rest
 * stay as they are. The way a tool keeps its filters in the URL, so a view can be shared and
 * linked into.
 */
export function useUrlPatch(): (patch: Record<string, string | null>) => void {
  const router = useRouter();
  const pathname = usePathname();
  const params = useUrlSearchParams();
  return (patch) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
}

/**
 * The same patch through the browser's own history: Next syncs useSearchParams from it with no request, where a router
 * navigation fetches the page's whole server payload again. For a pick the browser can answer from what it holds.
 */
export function patchAddress(patch: Record<string, string | null>): void {
  const url = new URL(window.location.href);
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === "") url.searchParams.delete(k);
    else url.searchParams.set(k, v);
  }
  window.history.replaceState(null, "", url);
}
