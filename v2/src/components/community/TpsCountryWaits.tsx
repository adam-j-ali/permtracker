import { BarRows } from "@/components/data/BarRows";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import type { ReportedSummary } from "@/lib/reportedSummary";
import { tpsDesignationOf } from "@convex/lib/tps";

/**
 * How long an I-821 took by the country the TPS is for, in whole months, from the TPS timelines people shared here. The build
 * (scripts/lib_reported_summary.py tps_country_view) sends no days and no country with few people, since the listed rows on this
 * page give days and mustn't be matched to a country. Draws nothing until a country has a figure.
 */
export function TpsCountryWaits({ rows }: { rows: ReportedSummary["tpsCountries"] }) {
  const known = (rows ?? []).flatMap((r) => {
    const label = tpsDesignationOf(r.id)?.name;
    return label ? [{ ...r, label }] : [];
  });
  if (known.length === 0) return null;
  return (
    <div className="mt-6 max-w-3xl">
      <h3 className="font-heading text-lg font-bold">By country</h3>{" "}
      <p className="mt-1 text-base text-muted-foreground">
        <KeepWhole>
          Half of the I-821s approved in the last 12 months took this long or less from filing, to the nearest month, by the country
          the TPS is for. First applications and re-registrations are together.
        </KeepWhole>
      </p>{" "}
      <div className="mt-4">
        <BarRows
          inline
          label="Median months from filing the I-821 to its approval, by country"
          rows={known.map((r) => ({
            key: r.id,
            label: r.label,
            sub: `${formatInt(r.n)} people`,
            value: r.months,
            text: `${formatInt(r.months)} ${r.months === 1 ? "month" : "months"}`,
            tone: "blue" as const,
          }))}
        />
      </div>
    </div>
  );
}
