"use client";

import { useEffect, useState } from "react";

import type { BulletinLine } from "@/lib/bulletinLineHistory";
import type { UscisChart } from "@/lib/uscisCharts";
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
): { line: BulletinLine | null; failed: boolean; uscisChart: { month: string; chart: UscisChart | null } | null } {
  const [line, setLine] = useState<BulletinLine | null>(null);
  // The chart USCIS accepts for an I-485 this month, from its own notice; null when it couldn't be read.
  const [uscisChart, setUscisChart] = useState<{ month: string; chart: UscisChart | null } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!set || !category || !country) return;
    let live = true;
    setFailed(false);
    dataFetch(`/api/bulletin-line?set=${set}&category=${category}&country=${country}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`bulletin line ${r.status}`);
        const body = (await r.json()) as { ok: boolean; line?: BulletinLine; uscisChart?: { month: string; chart: UscisChart | null } | null };
        if (live) {
          setLine(body.line ?? null);
          setUscisChart(body.uscisChart ?? null);
        }
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [set, category, country]);

  return { line, failed, uscisChart };
}
