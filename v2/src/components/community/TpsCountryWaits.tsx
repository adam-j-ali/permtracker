import { GroupWaits } from "@/components/community/GroupWaits";
import { KeepWhole } from "@/components/ui/keep-whole";
import type { ReportedSummary } from "@/lib/reportedSummary";
import { tpsDesignationOf } from "@convex/lib/tps";

/**
 * How long an I-821 took by the country the TPS is for, from the TPS timelines people shared here: totals from the build
 * (scripts/lib_reported_summary.py tps_country_view), each over five people or more. Draws nothing until a country has one.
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
          I-821s approved in the last 12 months, from filing to approval, by the country the TPS is for. First applications and
          re-registrations are together.
        </KeepWhole>
      </p>{" "}
      <div className="mt-4">
        <GroupWaits label="Median days from filing the I-821 to its approval, by country" rows={known} />
      </div>
    </div>
  );
}
