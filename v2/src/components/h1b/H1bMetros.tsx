"use client";

import { usePathname } from "next/navigation";

import { FoldedFigures } from "@/components/ui/phone-table";
import { keepWhole } from "@/components/ui/keep-whole";
import { PagedTable } from "@/components/ui/paged-table";
import { useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { formatInt, formatShareOf } from "@/lib/format";
import type { H1bMetroYear } from "@/lib/h1bRanks";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { FIELD_BOX } from "@/lib/fieldBox";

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
      <h2 id="h1b-metros" className={SECTION_TITLE}>
        Top metro areas
      </h2>{" "}
      <label className="mt-4 flex max-w-xs flex-col gap-1 text-base font-semibold">
        Fiscal year{" "}
        <select
          value={shown.fy}
          onChange={(e) => pick(e.target.value)}
          className={`w-full ${FIELD_BOX}`}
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
      <PagedTable
        label={`Top metro areas by certified LCAs, FY${shown.fy}`}
        className="mt-4 max-w-3xl"
        tableClassName="w-full border-collapse text-left text-base"
        headClassName="border-b-2 border-border text-sm text-muted-foreground"
        noun="metro areas"
        columns={[
          { label: "Metro area", className: "py-2 pr-3 font-semibold", keys: shown.metros.map(([title]) => title) },
          { label: keepWhole("LCAs"), sortLabel: "LCAs", className: "py-2 pr-3 text-right font-semibold", keys: shown.metros.map(([, lcas]) => lcas), descending: true },
          { label: "Positions", className: "py-2 pr-3 text-right font-semibold", keys: shown.metros.map(([, , positions]) => positions), descending: true, fold: true },
          { label: "Employers", className: "py-2 text-right font-semibold", keys: shown.metros.map(([, , , employers]) => employers), descending: true, fold: true },
        ]}
        rows={shown.metros.map(([title, lcas, positions, employers]) => (
              <tr key={title} className="border-b border-border max-sm:[&>td]:align-top">
                <th scope="row" className="py-2 pr-3 font-semibold max-sm:align-top">
                  {`${title} `}
                  <FoldedFigures
                    wrap
                    items={[
                      { key: "positions", label: "Positions", value: formatInt(positions) },
                      { key: "employers", label: "Employers", value: formatInt(employers) },
                    ]}
                  />
                </th>
                <td className="py-2 pr-3 text-right font-mono tabular-nums">{`${formatInt(lcas)} `}</td>
                <td className="py-2 pr-3 text-right font-mono tabular-nums max-sm:hidden">{`${formatInt(positions)} `}</td>
                <td className="py-2 text-right font-mono tabular-nums max-sm:hidden">{`${formatInt(employers)} `}</td>
              </tr>
            ))}
      />
    </section>
  );
}
