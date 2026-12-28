"use client";

import { BarRows } from "@/components/data/BarRows";
import { KeepWhole } from "@/components/ui/keep-whole";
import { SpanBoxes } from "@/components/ui/time-frame";
import { useStoredFrame } from "@/components/community/useStoredFrame";
import { formatInt } from "@/lib/format";
import { averageWords, type ReportedSummary, type TpsCountryRow } from "@/lib/reportedSummary";
import { timeFrameWords } from "@/lib/timeFrame";
import { tpsDesignationOf } from "@convex/lib/tps";

/**
 * How long an I-821 took by the country the TPS is for, in whole months, from the TPS timelines people shared here. The build
 * (scripts/lib_reported_summary.py tps_country_view) sends no days and no country with few people, since the listed rows on this
 * page give days and mustn't be matched to a country. Takes a time frame. Draws nothing until a country has a figure in one.
 */
export function TpsCountryWaits({ rows, frames }: { rows: ReportedSummary["tpsCountries"]; frames?: ReportedSummary["tpsCountryFrames"] }) {
  const frame = useStoredFrame();
  const named = (list: readonly TpsCountryRow[]) =>
    list.flatMap((r) => {
      const label = tpsDesignationOf(r.id)?.name;
      return label ? [{ ...r, label }] : [];
    });
  if (![rows ?? [], ...Object.values(frames ?? {})].some((list) => named(list).length > 0)) return null;
  const known = named(frame.of(rows ?? [], frames) ?? []);
  return (
    <div className="mt-6 max-w-3xl">
      <h3 className="font-heading text-lg font-bold">By country</h3>{" "}
      <p className="mt-1 text-base text-muted-foreground">
        <KeepWhole>
          {`Half of the I-821s approved ${timeFrameWords(frame.time)} took this long or less from filing, to the nearest month, by the country the TPS is for. First applications and re-registrations are together.`}
        </KeepWhole>
      </p>{" "}
      {frames ? (
        <div className="mt-3">
          <SpanBoxes value={frame.time} onChange={frame.setTime} />
        </div>
      ) : null}{" "}
      <div className="mt-4">
        {known.length === 0 ? <p className="text-base text-muted-foreground">{"Too few reports in that time for a figure."}</p> : <BarRows
          inline
          label="Median months from filing the I-821 to its approval, by country"
          rows={known.map((r) => ({
            key: r.id,
            label: r.label,
            sub: [`${formatInt(r.n)} people`, averageWords(r, "month")].filter(Boolean).join(", "),
            value: r.months,
            text: `${formatInt(r.months)} ${r.months === 1 ? "month" : "months"}`,
            tone: "blue" as const,
          }))}
        />}
      </div>
    </div>
  );
}
