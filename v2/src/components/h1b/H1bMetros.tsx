"use client";

import { usePathname } from "next/navigation";

import { keepWhole } from "@/components/ui/keep-whole";
import { ScrollBox } from "@/components/ui/scroll-box";
import { useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { formatInt, formatShareOf } from "@/lib/format";
import type { H1bMetroYear } from "@/lib/h1bRanks";

/** The metro areas with the most certified H-1B LCAs, by worksite, for the fiscal year picked (`?metros=`). */
export function H1bMetros({ years }: { years: (H1bMetroYear & { label: string })[] }) {
  const params = useUrlSearchParams();
  const pathname = usePathname();
  const asked = Number(params.get("metros"));
  const shown = years.find((y) => y.fy === asked) ?? years[0];
  if (!shown) return null;

  const pick = (fy: string) => {
    const next = new URLSearchParams(params.toString());
    if (Number(fy) === years[0]!.fy) next.delete("metros");
    else next.set("metros", fy);
    const query = next.toString();
    window.history.replaceState(window.history.state, "", query ? `${pathname}?${query}` : pathname);
  };

  return (
    <section aria-labelledby="h1b-metros" className="mt-12">
      <h2 id="h1b-metros" className="font-heading text-2xl font-bold">
        Top metro areas
      </h2>{" "}
      <label className="mt-4 flex max-w-xs flex-col gap-1 text-base font-semibold">
        Fiscal year{" "}
        <select
          value={shown.fy}
          onChange={(e) => pick(e.target.value)}
          className="min-h-11 w-full min-w-0 border-2 border-input bg-background px-3 text-base font-normal focus:outline-none focus:ring-2 focus:ring-primary"
        >
          {years.map((y) => (
            <option key={y.fy} value={y.fy}>
              {y.label}{" "}
            </option>
          ))}
        </select>
      </label>{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-muted-foreground">
        {keepWhole(
          `Certified H-1B LCAs by where the job is, in FY${shown.fy}. ${formatShareOf(shown.placed, shown.lcas)} of the year's LCAs name a city in a metro area we could match.`,
        )}
      </p>{" "}
      <ScrollBox label={`Top metro areas by certified LCAs, FY${shown.fy}`} className="mt-4 max-w-3xl">
        <table className="w-full min-w-[32rem] border-collapse text-left text-base">
          <thead>
            <tr className="border-b-2 border-border text-sm text-muted-foreground">
              <th scope="col" className="py-2 pr-3 font-semibold">Metro area </th>
              <th scope="col" className="py-2 pr-3 text-right font-semibold">{keepWhole("LCAs ")}</th>
              <th scope="col" className="py-2 pr-3 text-right font-semibold">Positions </th>
              <th scope="col" className="py-2 text-right font-semibold">Employers </th>
            </tr>
          </thead>
          <tbody>
            {shown.metros.map(([title, lcas, positions, employers]) => (
              <tr key={title} className="border-b border-border">
                <th scope="row" className="py-2 pr-3 font-semibold">{`${title} `}</th>
                <td className="py-2 pr-3 text-right font-mono tabular-nums">{`${formatInt(lcas)} `}</td>
                <td className="py-2 pr-3 text-right font-mono tabular-nums">{`${formatInt(positions)} `}</td>
                <td className="py-2 text-right font-mono tabular-nums">{`${formatInt(employers)} `}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>
    </section>
  );
}
