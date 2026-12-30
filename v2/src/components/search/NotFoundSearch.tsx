"use client";

import * as React from "react";
import { usePathname } from "next/navigation";

import { UniversalCaseBox } from "@/components/search/UniversalCaseBox";
import { askedWords } from "@/lib/search/didYouMean";

const noop = () => () => {};

/**
 * The 404 page's search box, holding what the missed address asked for. The page is rendered ahead of time, so the
 * address is read once a browser has it (NotFoundSuggestions reads it the same way).
 */
export function NotFoundSearch() {
  const pathname = usePathname();
  const mounted = React.useSyncExternalStore(noop, () => true, () => false);
  const asked = mounted && pathname ? askedWords(pathname) : "";
  return <UniversalCaseBox key={asked} source="not-found" flatFinder initialValue={asked} />;
}
