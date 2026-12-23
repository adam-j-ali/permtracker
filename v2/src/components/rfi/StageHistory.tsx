import { packSeries } from "@/components/rfi/packedSeries";
import { stageMeta } from "@/components/rfi/stageMeta";
import { StageHistoryPick } from "@/components/rfi/StageHistoryPick";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";

/** The statuses counted day by day: DOL's audit, deficiency, supervised recruitment and reconsideration ones. */
export const HISTORY_STATUSES = [
  "PENDING AUDIT RESPONSE",
  "NORD ISSUED",
  "SUPERVISED RECRUITMENT",
  "RECONSIDERATION APPEALS",
] as const;

/** One small line per status, each on its own scale: a single scale would flatten a status with one case. */
export function StageHistory({ series }: { series: Record<string, { date: string; value: number }[]> }) {
  const stages = HISTORY_STATUSES.map((status) => ({ label: stageMeta(status).label, series: packSeries(series[status] ?? []) }));
  return (
    <SearchParamsBoundary>
      <StageHistoryPick stages={stages} />
    </SearchParamsBoundary>
  );
}
