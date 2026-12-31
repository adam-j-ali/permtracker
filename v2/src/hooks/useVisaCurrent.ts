"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { BulletinLine } from "@/lib/bulletinLineHistory";
import { dataFetch } from "@/lib/net/dataFetch";
import { useSeededValues } from "@/components/app/FirstReads";
import { lineKeyOf, lineReadKey, withVisaCurrent, type ChartMonth, type LineReading } from "@/lib/visaAvailability";
import { easternDay } from "@convex/lib/time";

/**
 * The visa bulletin read for each line the given cases stand in (/api/bulletin-line, the route the public bulletin
 * pages and the case page's line card read), once per line. It returns the one way to put the reading on a case for
 * the road (`visaCurrent`, src/lib/visaAvailability.ts): a case whose line hasn't come, or failed, carries
 * `visaUnread`, so the visa step is never ticked and a pending I-485 is never dated without the bulletin read.
 */
export function useVisaCurrent(cases: readonly object[] | null | undefined): <T extends object>(c: T) => T {
  const keys = [...new Set((cases ?? []).map((c) => lineKeyOf(c)).filter((k): k is string => k !== null))].sort().join(",");
  // A line the server already read (lib/firstReads.ts) is on the case from the first draw, and isn't asked again.
  const seeded = useSeededValues();
  const [read, setRead] = useState<Readonly<Record<string, LineReading>>>(() =>
    Object.fromEntries(
      keys.split(",").flatMap((key) => {
        const reading = seeded[lineReadKey(key)] as LineReading | undefined;
        return reading ? [[key, reading]] : [];
      }),
    ),
  );
  // Today, Eastern, read once on mount: the clock is never read while rendering.
  const [today] = useState(() => easternDay(Date.now()));
  const asked = useRef(new Set<string>(Object.keys(read)));
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    for (const key of keys ? keys.split(",") : []) {
      if (asked.current.has(key)) continue;
      asked.current.add(key);
      const [set, category, country] = key.split("|");
      dataFetch(`/api/bulletin-line?set=${set}&category=${category}&country=${country}`)
        .then(async (r) => {
          if (!r.ok) throw new Error(`bulletin line ${r.status}`);
          const body = (await r.json()) as { line?: BulletinLine; uscisChart?: ChartMonth | null; uscisCharts?: ChartMonth[] | null };
          if (mounted.current) setRead((prev) => ({ ...prev, [key]: { line: body.line ?? null, uscisChart: body.uscisChart ?? null, uscisCharts: body.uscisCharts ?? null } }));
        })
        .catch(() => {
          // Unread, the step stays unticked; a later render asks again.
          asked.current.delete(key);
        });
    }
  }, [keys]);

  return useCallback(<T extends object>(c: T): T => {
    const key = lineKeyOf(c);
    if (!key) return c;
    return read[key] ? withVisaCurrent(c, read[key]!, today) : { ...c, visaUnread: true };
  }, [read, today]);
}
