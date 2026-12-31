"use client";

import { useEffect, useState } from "react";

import type { SchedulingReading } from "@/lib/consular/interviewEstimate";
import type { IvCategory } from "@/lib/consular/scheduling";
import { dataFetch } from "@/lib/net/dataFetch";

/** What /api/consular-scheduling answers for one consulate. */
export interface PostScheduling {
  name: string;
  readings: Record<IvCategory, SchedulingReading[]>;
  pausedSince: string | null;
  /** What people reported at this consulate: documents accepted to the interview, and the interview to the visa. */
  reported: { interview: ReportedSpan | null; visa: ReportedSpan | null } | null;
  /** How long a 221(g) lasted as people reported it, in words; null until enough have. */
  hold: string | null;
}

/** One span people reported, in days: its median, middle half, how many and over how long. */
export interface ReportedSpan {
  n: number;
  median: number;
  p25: number | null;
  p75: number | null;
  windowDays: number | null;
  /** Began the step and report no end; null under 5. */
  open?: number | null;
}

/**
 * One consulate's scheduling history (State's IV Scheduling Status Tool, as the consulate pages read it), from an
 * aggregate route that takes no case data, so a case's own month stays in the page. Read only once there's a post and a
 * case month to set against it (`enabled`); `failed` when it couldn't be. Shared by the case page's interview card and
 * the green card home.
 */
export function useConsularScheduling(post: string | null | undefined, enabled: boolean): { scheduling: PostScheduling | null; failed: boolean } {
  const [scheduling, setScheduling] = useState<PostScheduling | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!post || !enabled) return;
    let live = true;
    setFailed(false);
    dataFetch(`/api/consular-scheduling?post=${encodeURIComponent(post)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`consular scheduling ${r.status}`);
        const body = (await r.json()) as { ok: boolean } & Partial<PostScheduling>;
        if (!body.ok || !body.readings || !body.name) throw new Error("consular scheduling: no readings");
        if (live) setScheduling({ name: body.name, readings: body.readings, pausedSince: body.pausedSince ?? null, reported: body.reported ?? null, hold: body.hold ?? null });
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [post, enabled]);

  return { scheduling, failed };
}
