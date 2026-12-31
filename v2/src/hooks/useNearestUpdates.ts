"use client";

import { useEffect, useState } from "react";

import { dataFetch } from "@/lib/net/dataFetch";
import type { NearestUpdates } from "@/lib/updateFigures";

/**
 * Several cases' nearest groups at once (/api/updates?nearest=1), each address asked once a visit however many cases
 * share it. `failed` when any couldn't be read, so a list built on them never reads as "nothing quiet".
 */
export function useNearestUpdates(queries: readonly string[]): { found: ReadonlyMap<string, NearestUpdates>; failed: boolean } {
  const [got, setGot] = useState<{ found: ReadonlyMap<string, NearestUpdates>; failed: boolean }>({ found: new Map(), failed: false });
  const asked = [...new Set(queries)].sort().join(" ");
  useEffect(() => {
    if (!asked) return;
    let live = true;
    const each = asked.split(" ").map(async (query) => {
      const res = await dataFetch(`/api/updates?${query}`);
      if (!res.ok) throw new Error(`updates ${res.status}`);
      return [query, (await res.json()) as NearestUpdates | { group: null; figures: null }] as const;
    });
    void Promise.allSettled(each).then((all) => {
      if (!live) return;
      const found = new Map<string, NearestUpdates>();
      for (const r of all) if (r.status === "fulfilled" && r.value[1].group) found.set(r.value[0], r.value[1] as NearestUpdates);
      setGot({ found, failed: all.some((r) => r.status === "rejected") });
    });
    return () => {
      live = false;
    };
  }, [asked]);
  return got;
}
