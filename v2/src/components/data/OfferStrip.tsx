import { BarRows } from "@/components/data/BarRows";
import { formatDollars } from "@/lib/format";
import type { PlacedOffer as Placed } from "@/lib/wageStats";

const money = (v: number | null) => (v === null ? "n/a" : formatDollars(v));

/**
 * One wage beside two others for the job, as three bars on one dollar scale from zero: this wage (lime, the reader's
 * own), the middle wage and the wage a quarter are paid or more. Each bar is named where it's drawn. Hatched before a
 * wage is placed, so the frame shows the shape of the answer.
 */
export function OfferStrip({ placed, offer, name = "Your offer" }: { placed: Placed | null; offer: number | null; /** The first bar's name. */ name?: string }) {
  const ok = placed && placed.p50 !== null && placed.p75 !== null && offer !== null;
  if (!ok) {
    return (
      <div aria-hidden="true" className="mt-3 space-y-2">
        {["w-4/5", "w-3/5", "w-full"].map((w) => (
          <span key={w} className={`block h-2.5 border-dashed border-data-good-ink text-chart-green bg-hatch border ${w}`} />
        ))}
      </div>
    );
  }
  const { p50, p75 } = placed as { p50: number; p75: number };
  return (
    <BarRows
      className="mt-3"
      label="This wage beside others for the job"
      rows={[
        { key: "offer", label: name, value: offer, text: money(offer), tone: "primary" },
        { key: "median", label: "The middle wage for this job", value: p50, text: money(p50), tone: "blue" },
        { key: "p75", label: "A quarter are paid this or more", value: p75, text: money(p75), tone: "blue" },
      ]}
    />
  );
}
