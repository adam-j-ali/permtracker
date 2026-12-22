import { formatDollars } from "@/lib/format";
import type { PlacedOffer as Placed } from "@/lib/wageStats";

const money = (v: number | null) => (v === null ? "n/a" : formatDollars(v));

/**
 * One population as a strip: the middle half as a block, the median as a
 * rule, the offer as a marker above. Hatched before an offer is placed, so
 * the frame shows the shape of the answer.
 */
export function OfferStrip({ placed, offer, name = "Your offer" }: { placed: Placed | null; offer: number | null; /** What the marker is. */ name?: string }) {
  const ok = placed && placed.p25 !== null && placed.p50 !== null && placed.p75 !== null && offer !== null;
  if (!ok) {
    return (
      <div aria-hidden="true" className="relative mt-3 h-12">
        <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-input" />
        <span className="absolute inset-y-1 left-[30%] w-[38%] border-dashed border-data-good-ink text-chart-green bg-hatch border" />
        <span className="absolute inset-y-0 left-[48%] w-0.5 bg-data-good-ink" />
      </div>
    );
  }
  const { p25, p50, p75 } = placed as { p25: number; p50: number; p75: number };
  const spread = Math.max(1, p75 - p25);
  const lo = Math.min(offer, p25 - spread);
  const hi = Math.max(offer, p75 + spread);
  const at = (v: number) => ((v - lo) / (hi - lo)) * 100;
  const mark = at(offer);
  return (
    <div className="mt-3">
      <div aria-hidden="true" className="relative h-12">
        {/* The axis stays a control-grey rule; the marks take the wage bands'
            colours (round 3): the middle half soft green with its dark green
            edge, the median dark green, the offer in amber ink. */}
        <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-input" />
        <span className="absolute inset-y-1 border-2 border-data-good-ink bg-chart-green" style={{ left: `${at(p25)}%`, width: `${at(p75) - at(p25)}%` }} />
        <span className="absolute inset-y-0 w-1 -translate-x-1/2 bg-data-good-ink" style={{ left: `${at(p50)}%` }} />
        <span className="absolute -top-1 bottom-[-4px] w-1.5 -translate-x-1/2 bg-data-warn-ink" style={{ left: `${mark}%` }} />
      </div>{" "}
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <li><span aria-hidden="true" className="mr-1.5 inline-block size-2.5 bg-data-warn-ink align-middle" />{name} <b className="tabular-nums">{money(offer)}</b>{" "}</li>{" "}
        <li><span aria-hidden="true" className="mr-1.5 inline-block size-2.5 bg-data-good-ink align-middle" />Median <b className="tabular-nums">{money(p50)}</b>{" "}</li>{" "}
        <li><span aria-hidden="true" className="mr-1.5 inline-block size-2.5 border-data-good-ink bg-chart-green align-middle border" />Middle half <b className="tabular-nums">{money(p25)} to {money(p75)}</b>{" "}</li>
      </ul>
    </div>
  );
}
