import { ScrollBox } from "@/components/ui/scroll-box";
import { formatAsOf } from "@/lib/dolFormat";
import type { WarnSectorTotals } from "@/lib/warnIndustry";

const int = (n: number) => n.toLocaleString("en-US");

/** Notices by NAICS sector, for the states whose notices name one, with how much of the whole that covers. */
export function WarnByIndustry({ totals, notices, asOf }: { totals: WarnSectorTotals; notices: number; asOf: string | null }) {
  const classified = totals.named - totals.unclassified;
  return (
    <section className="mt-10 max-w-3xl" aria-labelledby="by-industry">
      <h2 id="by-industry" className="font-heading text-2xl font-bold">
        Notices by industry
      </h2>{" "}
      <p className="mt-3 text-base leading-relaxed text-soft">
        Only {int(totals.states)} states print an industry, so this isn&apos;t a national picture. It counts{" "}
        {int(classified)} of the {int(notices)} notices held{asOf ? ` to ${formatAsOf(asOf)}` : ""}.
        {totals.unclassified > 0
          ? ` Another ${int(totals.unclassified)} name an industry in words that aren't a standard sector.`
          : ""}
      </p>{" "}
      <ScrollBox label="Layoff notices by industry" className="mt-4">
        <table className="w-full border-t-2 border-border text-left text-base">
          <thead>
            <tr className="border-b-2 border-border">
              <th scope="col" className="py-2 pr-3 font-bold">Industry (NAICS sector){" "}</th>
              <th scope="col" className="px-3 py-2 text-right font-bold">Notices{" "}</th>
              <th scope="col" className="py-2 pl-3 text-right font-bold">Workers{" "}</th>
            </tr>
          </thead>
          <tbody>
            {totals.sectors.map((s) => (
              <tr key={s.name} className="border-b border-border">
                <th scope="row" className="py-2 pr-3 font-medium">{s.name}{" "}</th>
                <td className="px-3 py-2 text-right font-mono tabular-nums">{int(s.notices)}{" "}</td>
                <td className="py-2 pl-3 text-right font-mono tabular-nums">{int(s.workers)}{" "}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>
    </section>
  );
}
