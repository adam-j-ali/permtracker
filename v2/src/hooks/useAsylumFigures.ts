"use client";

import { useEffect, useState } from "react";

import type { AsylumFigures } from "@/lib/asylumFigures";
import { dataFetch } from "@/lib/net/dataFetch";

/**
 * What shared asylum timelines add up to (/api/step-estimates?view=asylum). The request carries nothing about the case.
 * Null until it's read, while too few people have shared, and when it can't be read: the step then says nothing of it.
 */
export function useAsylumFigures(enabled: boolean): AsylumFigures | null {
  const [figures, setFigures] = useState<AsylumFigures | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    dataFetch("/api/step-estimates?view=asylum")
      .then(async (r) => {
        const body = r.ok ? ((await r.json()) as { figures?: AsylumFigures | null }) : null;
        if (live && body?.figures) setFigures(body.figures);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [enabled]);
  return figures;
}
