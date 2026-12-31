import { KeepWhole } from "@/components/ui/keep-whole";
import { formatDollars } from "@/lib/format";
import type { Ladder } from "@/lib/wageLadder";

import { WageRuler } from "./WageRuler";

/** What a job pays, as the range most offers fell in with the halfway mark on it. The caller passes a complete ladder. */
export function PayAnswer({ year, everyone, pooled }: { year: Ladder; everyone: number | null; pooled: number | null }) {
  const [p5, p10, p50, p90, p95] = [year.p5!, year.p10!, year.p50!, year.p90!, year.p95!];
  return (
    <div className="object p-5 sm:p-6" data-answer="">
      <p className="text-lg font-semibold">8 of 10 certified offers in {year.label} paid between</p>{" "}
      <p className="mt-1 font-heading text-3xl font-bold leading-tight sm:text-5xl">
        {`${formatDollars(p10)} and ${formatDollars(p90)}`}
      </p>{" "}
      <WageRuler
        low={p5}
        high={p95}
        from={p10}
        to={p90}
        mark={p50}
        label={`Offers from ${formatDollars(p10)} to ${formatDollars(p90)} a year, half above ${formatDollars(p50)}`}
      />{" "}
      <p className="mt-2 text-lg">
        Half paid more than <b className="font-bold">{formatDollars(p50)}</b>, the black mark.
        {everyone !== null ? ` Across every PERM job, half paid more than ${formatDollars(everyone)}.` : ""}
      </p>{" "}
      {pooled !== null && Math.round(pooled) !== Math.round(p50) ? (
        <p className="mt-1 text-base text-soft">
          <KeepWhole>{`The ${formatDollars(pooled)} at the top counts every filing since FY2024, ended either way.`}</KeepWhole>
        </p>
      ) : null}
    </div>
  );
}
