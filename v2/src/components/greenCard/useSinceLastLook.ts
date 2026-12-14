"use client";

import { useEffect, useState } from "react";

import { movedWords, sinceLastLook, type Moved, type Seen } from "@/lib/greenCard/sinceLastLook";
import { readerToday } from "@/lib/readerToday";

/** A short, one-way name for a road: the store never holds a receipt or case number as written. */
function roadKey(numbers: readonly string[]): string {
  let h = 2166136261;
  for (const ch of numbers.join("|")) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * What each of the home's figures did since the person last looked, kept in this browser alone (the figures are
 * worked out here from public data, src/lib/greenCard/sinceLastLook.ts). Nothing on the first look, on a sample road,
 * for a figure that didn't move, or where the browser keeps nothing (a private window): the figures show as they are.
 */
export function useSinceLastLook(
  numbers: readonly string[] | null,
  values: Record<string, number | null>,
): Record<string, Moved | undefined> {
  const [moves, setMoves] = useState<Record<string, Moved | undefined>>({});
  const present = Object.fromEntries(Object.entries(values).filter(([, v]) => typeof v === "number")) as Record<string, number>;
  const signature = JSON.stringify(present);
  const key = numbers && numbers.length > 0 ? `pt-home-since:${roadKey(numbers)}` : null;
  useEffect(() => {
    if (!key || Object.keys(present).length === 0) return;
    try {
      const raw = window.localStorage.getItem(key);
      const seen = (raw ? JSON.parse(raw) : {}) as Seen;
      const { baseline, next } = sinceLastLook(seen, readerToday(), present);
      window.localStorage.setItem(key, JSON.stringify(next));
      if (!baseline) return;
      const out: Record<string, Moved | undefined> = {};
      for (const [k, v] of Object.entries(present)) {
        const before = baseline.values[k];
        const moved = typeof before === "number" ? movedWords(k, v, before, baseline.day) : null;
        if (moved) out[k] = moved;
      }
      setMoves(out);
    } catch {
      // A browser that keeps nothing: the figures show without a move.
    }
    // `present` is read through its signature, so a new object with the same figures doesn't re-run this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, signature]);
  return moves;
}
