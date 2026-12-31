import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { PagedTable } from "@/components/ui/paged-table";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { formatDollars, formatInt } from "@/lib/format";
import {
  cityGeo,
  marketPayForArea,
  priceParity,
  wageLevelsForArea,
} from "@/lib/db/reference";

import { socGroup } from "@/lib/socCode";
import { PayBars } from "@/components/data/PayBars";
import { payBars, type PayRow } from "./payRows";
import { entityHref } from "@/lib/entityPayload";
import { keepWhole } from "@/components/ui/keep-whole";
import { CARD_TITLE } from "@/lib/pageTitle";
import { wageYearLabel } from "@convex/lib/months";

/**
 * Where a worksite city sits and what the jobs filed there pay in its metro.
 *
 * Census places the city in a county and metro area; DOL's own tables put the
 * county in a prevailing wage area. For the jobs filed most in the city, the
 * figure draws BLS's median pay for that metro, with DOL's four levels there in the table.
 * BEA's price level for the metro joins once its key exists. Every part is
 * left out when its source has nothing for this city.
 */


const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
/** Small counts as words, the way a sentence says them. */
export function countWord(n: number): string {
  return WORDS[n] ?? String(n);
}

/** "Bronx, Kings and New York counties", or the full names when the kinds differ. */
export function countyPhrase(names: string[]): string {
  const bare = names.every((n) => n.endsWith(" County")) ? names.map((n) => n.slice(0, -" County".length)) : names;
  const list = bare.length > 1 ? `${bare.slice(0, -1).join(", ")} and ${bare.at(-1)}` : (bare[0] ?? "");
  return bare === names ? list : `${list} counties`;
}

export interface CityJob {
  code: string;
  title: string;
  slug: string | null;
  n: number;
}

export async function CityReference({
  cityKey,
  label,
  jobs,
  jobsNoun,
}: {
  cityKey: string;
  label: string;
  jobs: CityJob[];
  /** What `n` counts: "PERM decisions" or "certified LCAs". */
  jobsNoun: string;
}) {
  const geo = await cityGeo(cityKey);
  if (!geo) return null;
  // A city's PERM record reaches back to FY2016, when jobs carried 2010 SOC
  // codes BLS and DOL no longer publish, so look a little further down the
  // list and keep the first six that have current figures.
  const top = jobs.slice(0, 18);
  const area = geo.wageArea;
  const [pay, levels, parity] = await Promise.all([
    area ? marketPayForArea(area, top.map((j) => j.code)) : Promise.resolve([]),
    area ? wageLevelsForArea(area, top.map((j) => j.code)) : Promise.resolve([]),
    geo.cbsa ? priceParity(geo.cbsa) : Promise.resolve(null),
  ]);
  const payBy = new Map(pay.map((p) => [p.soc, p]));
  const levelBy = new Map(levels.map((l) => [l.soc, l]));
  const bands: PayRow[] = top
    .map((j): PayRow | null => {
      const p = payBy.get(socGroup(j.code) ?? "");
      const l = levelBy.get(socGroup(j.code) ?? "");
      if (!p && !l) return null;
      return {
        key: j.code,
        label: j.title,
        note: `${formatInt(j.n)} ${jobsNoun}`,
        pay: p ?? null,
        levels: l ? l.yearly : null,
        href: j.slug ? entityHref("occupation", j.slug) : null,
      };
    })
    .filter((b): b is PayRow => b !== null)
    .slice(0, 6);
  const year = levels[0]?.wageYear ?? null;
  const series = pay[0]?.series ?? null;
  const placed = geo.countyBasis === "nearest-in-state" ? "near" : "in";
  // A city whose counties fall in different wage areas has no one area; the
  // figures are for the one at its center, and the page says so.
  const split = (geo.wageAreas ?? 0) > 1;

  return (
    <>
      <section className="mt-10 bg-sage p-6 sm:p-8 border-2 shadow-hard border-border" aria-labelledby="city-where">
        <h2 id="city-where" className={CARD_TITLE}>
          Where {label} sits
        </h2>{" "}
        <dl className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3 [&>*]:min-w-0">
          {geo.counties ? (
            <div className="bg-sage p-4">
              <dt className="text-sm font-bold text-muted-foreground">Counties</dt>{" "}
              <dd className="mt-1 text-base font-bold">
                {geo.counties.length <= 6 ? countyPhrase(geo.counties) : `${geo.counties.length} counties`}
              </dd>{" "}
              <dd className="mt-1 text-sm text-muted-foreground">
                {`Census places ${geo.placeName ?? label} in ${geo.counties.length === 2 ? "both" : `all ${countWord(geo.counties.length)}`}`}
              </dd>
            </div>
          ) : geo.countyName ? (
            <div className="bg-sage p-4">
              <dt className="text-sm font-bold text-muted-foreground">County</dt>{" "}
              <dd className="mt-1 text-base font-bold">{geo.countyName}</dd>{" "}
              <dd className="mt-1 text-sm text-muted-foreground">
                {geo.countyBasis === "nearest"
                  ? "The place spans several counties, and this one is nearest its center"
                  : geo.countyBasis === "nearest-in-state"
                    ? "The nearest county, since Census lists the place in no current one"
                    : `Census places ${geo.placeName ?? label} ${placed} it`}
              </dd>
            </div>
          ) : null}{" "}
          <div className="bg-sage p-4">
            <dt className="text-sm font-bold text-muted-foreground">Metro area</dt>{" "}
            <dd className="mt-1 text-base font-bold">{geo.cbsaTitle ?? "Outside any metro area"}</dd>{" "}
            {geo.cbsaType ? (
              <dd className="mt-1 text-sm text-muted-foreground">
                {geo.cbsaType === "metro" ? "Metropolitan statistical area" : "Micropolitan statistical area"}
              </dd>
            ) : null}
          </div>{" "}
          {geo.wageAreaName ? (
            <div className="bg-sage p-4">
              <dt className="text-sm font-bold text-muted-foreground">DOL wage area</dt>{" "}
              <dd className="mt-1 text-base font-bold">{geo.wageAreaName}</dd>{" "}
              <dd className="mt-1 text-sm text-muted-foreground">
                {split
                  ? `For ${geo.countyName ?? "the county"}, at the city's center. Its counties sit in ${countWord(geo.wageAreas ?? 0)} wage areas`
                  : geo.wageYear
                    ? `The area DOL sets prevailing wages for, wage year ${wageYearLabel(geo.wageYear)}`
                    : "The area DOL sets prevailing wages for"}
              </dd>
            </div>
          ) : null}
        </dl>
        {parity?.all != null ? (
          <p className="mt-4 max-w-3xl text-base leading-relaxed">
            <span className="font-heading text-2xl font-bold tabular-nums">{parity.all.toFixed(1)}</span>{" "}
            is BEA&apos;s price level for the {geo.cbsaTitle} metro area in {parity.year}, against 100 for the country
            as a whole
            {parity.housing != null ? `; for housing rents it's ${parity.housing.toFixed(1)}` : ""}. A salary here buys
            about {Math.round(10000 / parity.all)}% of what the same salary buys at the national price level.
          </p>
        ) : null}
      </section>

      {bands.length ? (
        <FigurePlate
          title={`What these jobs pay in ${geo.wageAreaName ?? geo.cbsaTitle ?? label}`}
          subject={`${series ? `BLS ${series}` : "BLS"}${year ? `, DOL wage year ${wageYearLabel(year)}` : ""}`}
          caption={`The jobs filed most in ${label}. Each bar is the middle pay employers in the metro report for that job; the table adds DOL's four prevailing wage levels there.${split ? ` ${label} spans ${countWord(geo.wageAreas ?? 0)} of DOL's wage areas. These figures are for ${geo.wageAreaName}, which takes in its center.` : ""}`}
          source="BLS Occupational Employment and Wage Statistics; DOL OFLC wage tables"
          className="mt-10"
        >
          <PayBars rows={payBars(bands)} label={`Typical pay in ${label}, by job`} />
          <PagedTable
            label={`Market pay and DOL wage levels in ${label}`}
            className="mt-6"
            tableClassName="w-full text-left text-base xl:min-w-[40rem] sm:max-xl:text-sm sm:max-xl:[&_th]:pr-2 sm:max-xl:[&_td]:pr-2"
            caption={<caption className="sr-only">Market pay and DOL wage levels for the jobs filed most here{" "}</caption>}
            headClassName="border-b-2 border-border text-sm text-muted-foreground"
            noun="jobs"
            columns={[
              { label: "Job", className: "py-2 pr-4 font-bold", keys: bands.map((b) => b.label) },
              { label: "BLS typical", className: "py-2 pr-4 text-right font-bold", keys: bands.map((b) => b.pay?.median ?? null), descending: true },
              ...["I", "II", "III", "IV"].map((l, i) => ({ label: `Level ${l}`, className: "py-2 pr-4 text-right font-bold", keys: bands.map((b) => b.levels?.[i] ?? null), descending: true, fold: true })),
            ]}
            rows={bands.map((b) => {
                  const job = top.find((j) => j.code === b.key);
                  return (
                    <tr key={b.key} className="border-b border-border/60">
                      <td className="py-2 pr-4">
                        {job?.slug ? (
                          <IntentLink href={entityHref("occupation", job.slug)} className="link max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">
                            {keepWhole(b.label)}
                          </IntentLink>
                        ) : (
                          b.label
                        )}{" "}
                        {/* A phone has no room for four more columns, so the levels sit under the job. */}
                        <span className="block text-sm tabular-nums text-muted-foreground sm:hidden">
                          {["I", "II", "III", "IV"].map((l, i) => `Level ${l} ${b.levels?.[i] != null ? formatDollars(b.levels[i] as number) : "not given"}`).join(", ")}
                        </span>
                      </td>
                      <td className="py-2 pr-4 text-right tabular-nums">{b.pay?.median != null ? formatDollars(b.pay.median) : "—"}{" "}</td>
                      {[0, 1, 2, 3].map((i) => (
                        <td key={i} className="hidden py-2 pr-4 text-right tabular-nums sm:table-cell">
                          {b.levels?.[i] != null ? formatDollars(b.levels[i] as number) : "—"}{" "}
                        </td>
                      ))}
                    </tr>
                  );
                })}
          />
          {area ? (
            <p className="mt-3 text-sm text-muted-foreground">
              <Link href="/tools/wage-levels" className="link max-sm:py-3.5">
                Any job in any area, and every wage year since 2021-22, in the wage-level tool
              </Link>
              .
            </p>
          ) : null}
        </FigurePlate>
      ) : null}
    </>
  );
}
