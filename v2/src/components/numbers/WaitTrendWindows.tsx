"use client";

import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { PanelTabs } from "@/components/ui/panel-tabs";
import { formatInt } from "@/lib/format";
import { waitWindows, type SeriesMonth } from "@/lib/pwdNow";
import { unpackTrend, type PackedTrend } from "@/lib/waitTrendPack";
import { monthTick, monthYear } from "@convex/lib/months";

const SHUTDOWN = "2025-10";

/**
 * The charts of `WaitTrendChart`, drawn from the packed months. The server still draws all of it into the HTML, every
 * window and its hidden table included; being a client part only keeps the drawn months out of the page's data.
 */
export function WaitTrendWindows({
  packed,
  filesEnd,
  noun,
  label,
  idBase,
}: {
  packed: PackedTrend;
  /** The last month of DOL's published files, "2026-06". */
  filesEnd: string;
  noun: string;
  label: string;
  idBase: string;
}) {
  const series = unpackTrend(packed);
  const newest = series[series.length - 1]!.m;
  const column = (m: SeriesMonth): Column => {
    const name = monthYear(m.m) ?? m.m;
    if (m.gap) {
      return { key: m.m, value: 0, gap: true, label: name, tip: `${name}\nNo reading: ${GAP_WHY[gapReason(m.m, filesEnd)]}` };
    }
    return {
      key: m.m,
      value: m.p50,
      label: name,
      now: m.m === newest,
      partial: m.partial === true,
      tip: `Decided in ${name}${m.partial ? " (so far)" : ""}\ntypical ${formatInt(m.p50)} days\nhalf between ${formatInt(m.p25)} and ${formatInt(m.p75)} days\n${formatInt(m.n)} ${noun}\n${m.from === "sweep" ? "our check of DOL's case status" : "DOL's published files"}`,
    };
  };
  const chart = (months: SeriesMonth[], chartLabel: string, scaleMax?: number) => (
    <ColumnChart
      columns={months.map(column)}
      label={chartLabel}
      first={monthTick(`${months[0]!.m}-01`) ?? ""}
      last={monthTick(`${months[months.length - 1]!.m}-01`) ?? ""}
      unit="days"
      gapKey={gapKey(months, filesEnd)}
      partialKey="This month so far"
      scaleMax={scaleMax}
      line
    />
  );

  const windows = waitWindows(series);
  if (windows.length < 2) return chart(series, label);
  // One scale for every window: a window of fast years mustn't fill the chart's height as a slow one does.
  const scaleMax = Math.max(1, ...series.map((m) => (m.gap ? 0 : m.p50)));
  return (
    <PanelTabs
      label="Years shown"
      tabs={windows.map((w) => ({
        id: `${idBase}-${w.id}`,
        label: w.label,
        panel: chart(w.months, `${label}, ${w.label}`, scaleMax),
      }))}
    />
  );
}

type GapReason = "shutdown" | "later" | "thin";

const GAP_WHY: Record<GapReason, string> = {
  shutdown: "the federal shutdown: DOL decided almost nothing",
  later: "after DOL's last published file, before our own check's measured months",
  thin: "too few decisions to measure",
};

function gapReason(m: string, filesEnd: string): GapReason {
  return m === SHUTDOWN ? "shutdown" : m > filesEnd ? "later" : "thin";
}

/** The key names only the reasons these months have. */
function gapKey(months: SeriesMonth[], filesEnd: string): string {
  const why = new Set(months.filter((m) => m.gap).map((m) => gapReason(m.m, filesEnd)));
  if (why.size === 1 && why.has("shutdown")) return "No reading: October 2025, the federal shutdown";
  const parts = [
    why.has("shutdown") ? "the October 2025 shutdown" : null,
    why.has("later") ? "not measured yet" : null,
    why.has("thin") ? "too few decisions to measure" : null,
  ].filter((p): p is string => p !== null);
  return `No reading that month: ${parts.join(", or ")}`;
}
