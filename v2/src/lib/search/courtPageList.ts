import { useMemo } from "react";

import { unpackCourtPages, type CourtPage, type PackedCourtPage } from "./courtPages";
import { lazyList } from "./lazyList";

/** Every immigration court and judge with a page, from /court-names.json, fetched at most once per visit (lazyList). */
const packed = lazyList<PackedCourtPage>("/court-names.json");

export function useCourtPages(enabled: boolean): { list: CourtPage[]; failed: boolean; ready: boolean } {
  const { list, failed, ready } = packed.useList(enabled);
  return { list: useMemo(() => unpackCourtPages(list), [list]), failed, ready };
}
/** For tests: forget the fetched list. */
export const resetCourtPageList = packed.reset;
