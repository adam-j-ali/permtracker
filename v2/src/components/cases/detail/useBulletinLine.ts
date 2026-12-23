"use client";

import { useEffect, useState } from "react";

import type { BulletinLine } from "@/lib/bulletinLineHistory";
import type { ChartMonth } from "@/lib/visaAvailability";
import { dataFetch } from "@/lib/net/dataFetch";

/**
 * One visa bulletin line, every month the archive holds, from the route the public bulletin pages read
 * (/api/bulletin-line), so a case page and the public line page can't disagree. Nothing is asked until the line is
 * named. A failed read says so (`failed`), never an empty line.
 */
export function useBulletinLine(
  set: string | null | undefined,
  category: string | null | undefined,
  country: string | null | undefined,
): { line: BulletinLine | null; failed: boolean; uscisCharts: ChartMonth[] | null } {
  const [line, setLine] = useState<BulletinLine | null>(null);
  // The chart USCIS accepts for an I-485, each month its notice names; null when it couldn't be read.
  const [uscisCharts, setUscisCharts] = useState<ChartMonth[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!set || !category || !country) return;
    let live = true;
    setFailed(false);
    dataFetch(`/api/bulletin-line?set=${set}&category=${category}&country=${country}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`bulletin line ${r.status}`);
        const body = (await r.json()) as { ok: boolean; line?: BulletinLine; uscisCharts?: ChartMonth[] | null };
        if (live) {
          setLine(body.line ?? null);
          setUscisCharts(body.uscisCharts ?? null);
        }
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [set, category, country]);

  return { line, failed, uscisCharts };
}
