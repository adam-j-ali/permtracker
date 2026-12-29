import "server-only";

import { cache } from "react";

import type { HourSum, LaneNow } from "@/lib/borderWaits";

import { one, rows } from "./client";

/**
 * The land border tables scripts/ingest_border_waits.py writes. Before its first run they don't exist, which reads as
 * no reading yet; any other failed read throws, so a page keeps its last good render.
 */
const orNone = <T,>(none: T) => (e: unknown): T => {
  if (/no such table/i.test(String(e))) return none;
  throw e;
};

export interface BorderNow {
  lanes: Map<string, LaneNow[]>;
  /** Each crossing's hours and CBP's notice, by slug. */
  crossings: Map<string, { hours: string; notice: string }>;
}

export const getBorderNow = cache(async (): Promise<BorderNow> => {
  const [lanes, crossings] = await Promise.all([
    rows<Record<string, unknown>>("SELECT crossing, lane, status, minutes, lanes_open, read_at FROM border_wait_now WHERE status <> 'unlisted'").catch(orNone([])),
    rows<{ crossing: string; hours: string; notice: string }>("SELECT crossing, hours, notice FROM border_wait_crossings").catch(orNone([])),
  ]);
  const by = new Map<string, LaneNow[]>();
  for (const r of lanes) {
    const slug = String(r.crossing);
    const list = by.get(slug) ?? [];
    list.push({
      lane: String(r.lane),
      status: String(r.status) as LaneNow["status"],
      minutes: r.minutes === null ? null : Number(r.minutes),
      lanesOpen: r.lanes_open === null ? null : Number(r.lanes_open),
      readAt: r.read_at === null ? null : String(r.read_at),
    });
    by.set(slug, list);
  }
  return { lanes: by, crossings: new Map(crossings.map((c) => [c.crossing, { hours: c.hours, notice: c.notice }])) };
});

/** The sums behind the usual wait at one crossing on one weekday (Sunday 0), and the first day we hold for it. */
export const getBorderUsual = cache(async (crossing: string, weekday: number): Promise<{ sums: HourSum[]; firstDay: string | null }> => {
  const [sums, first] = await Promise.all([
    rows<Record<string, unknown>>(
      "SELECT lane, hour, readings, minutes_total FROM border_wait_hours WHERE crossing = ? AND weekday = ?",
      [crossing, weekday],
    ).catch(orNone([])),
    one<{ first: string | null }>("SELECT MIN(first_day) AS first FROM border_wait_hours WHERE crossing = ?", [crossing]).catch(orNone(null)),
  ]);
  return {
    sums: sums.map((r) => ({ lane: String(r.lane), hour: Number(r.hour), readings: Number(r.readings), minutesTotal: Number(r.minutes_total) })),
    firstDay: first?.first ?? null,
  };
});
