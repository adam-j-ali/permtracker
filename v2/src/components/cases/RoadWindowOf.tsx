"use client";

import { useCallback, useEffect, useState } from "react";

import type { RoadWindow } from "@/lib/caseRoadView";
import { useRoadWindow } from "./useRoadWindow";

/** Each case's window by its id, for a page that lists several. A case with no dated estimate is null. */
export type WindowsByCase = Readonly<Record<string, RoadWindow | null>>;

/** The windows read so far, and where each `RoadWindowOf` hands its own up. */
export function useWindowsByCase(): [WindowsByCase, (id: string, w: RoadWindow | null) => void] {
  const [read, setRead] = useState<WindowsByCase>({});
  return [read, useCallback((id: string, w: RoadWindow | null) => setRead((r) => ({ ...r, [id]: w })), [])];
}

/**
 * Reads one case's estimate (the case page's own) and hands it up, so a list can order its cases by it and print it.
 * `row` carries its visa bulletin reading already (useVisaCurrent). Draws nothing.
 */
export function RoadWindowOf({ row, onRead }: { row: Record<string, unknown>; onRead: (id: string, w: RoadWindow | null) => void }): null {
  const id = String(row._id);
  const key = JSON.stringify(useRoadWindow(row));
  useEffect(() => {
    onRead(id, JSON.parse(key) as RoadWindow | null);
  }, [id, key, onRead]);
  return null;
}
