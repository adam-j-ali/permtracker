import { LineChart } from "@/components/numbers/LineChart";
import { stageMeta } from "@/components/rfi/stageMeta";

/** The statuses counted day by day: DOL's audit, deficiency, supervised recruitment and reconsideration ones. */
export const HISTORY_STATUSES = [
  "PENDING AUDIT RESPONSE",
  "NORD ISSUED",
  "SUPERVISED RECRUITMENT",
  "RECONSIDERATION APPEALS",
] as const;

/** One small line per status, each on its own scale: a single scale would flatten a status with one case. */
export function StageHistory({ series }: { series: Record<string, { date: string; value: number }[]> }) {
  return (
    <ul className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 [&>*]:min-w-0">
      {HISTORY_STATUSES.map((status) => {
        const points = series[status] ?? [];
        const { label } = stageMeta(status);
        const newest = points.at(-1)?.value;
        return (
          <li key={status} className="border-2 border-border bg-card p-4">
            {" "}
            <h3 className="font-heading text-lg font-bold">{`${label}, day by day`}</h3>{" "}
            <p className="mt-1 text-base text-soft">{`${newest?.toLocaleString("en-US") ?? 0} at the end of the newest day counted.`}</p>{" "}
            <LineChart
              className="mt-3"
              points={points}
              label={`PERM cases at ${label} at the end of each day`}
              noun="cases"
              surface="card"
              xTicks={4}
            />
          </li>
        );
      })}
    </ul>
  );
}
