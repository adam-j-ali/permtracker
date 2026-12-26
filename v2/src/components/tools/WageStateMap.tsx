"use client";

import { useEffect, useRef, useState } from "react";

import { EntityStateMap, type MapMeasure } from "@/components/entities/EntityStateMap";
import { buttonVariants } from "@/components/ui/button";
import { ChoiceRow } from "@/components/ui/choice-row";
import { LIST_SIZE_OPTIONS, Pagination, usePagedRows } from "@/components/ui/pagination";
import { formatDollars } from "@/lib/format";
import { dataFetch } from "@/lib/net/dataFetch";
import type { StateLevels } from "@/lib/db/reference";
import type { MapState } from "@/lib/stateMap";
import { stateName } from "@/lib/usStateNames";

/**
 * One job's wage at a level, state by state: each state shaded by its middle wage area, with the lowest and highest
 * area said beside it. From the same stored tables as the areas list below; the areas themselves are there, state by
 * state, once a state is picked above. The table under the map says the same figures in short pages. An area where
 * DOL prints "High Wage" instead of a figure is counted beside its state and left out of the middle; where those
 * areas outnumber the ones with a figure, the state shows no figure and is never the highest or lowest.
 */

const LEVELS = ["I", "II", "III", "IV"] as const;
type Load = { kind: "loading" } | { kind: "ready"; wageYear: number; states: StateLevels[] } | { kind: "error" };

const usd = (n: number) => formatDollars(n);
/** $142k on a tile and in the key. */
const short = (n: number) => `$${Math.round(n / 1000)}k`;

/** The three cuts that split the states into four groups of about equal size. */
export function quarterBreaks(values: readonly number[]): [number, number, number] {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
  return [at(0.25), at(0.5), at(0.75)];
}

/** Areas without a figure outnumber those with one: a middle of the few would not speak for the state. */
export const isWithheld = (s: Pick<StateLevels, "areas" | "highWage">) => (s.highWage ?? 0) > s.areas;

const noFigure = (s: StateLevels) => `No figure for ${s.highWage} of ${s.areas + s.highWage} areas: DOL prints "High Wage" there.`;

export function WageStateMap({ soc, startLevel = "II" }: { soc: string; startLevel?: (typeof LEVELS)[number] }) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [level, setLevel] = useState<string>(startLevel);
  const [ask, setAsk] = useState(0);

  useEffect(() => {
    let live = true;
    setLoad({ kind: "loading" });
    dataFetch(`/api/wage-levels/areas?soc=${encodeURIComponent(soc)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: { ok?: boolean; wageYear?: number | null; states?: StateLevels[] }) => {
        if (!j?.ok) throw new Error("not ok");
        if (live) setLoad({ kind: "ready", wageYear: j.wageYear ?? 0, states: j.states ?? [] });
      })
      .catch(() => {
        if (live) setLoad({ kind: "error" });
      });
    return () => {
      live = false;
    };
  }, [soc, ask]);

  const i = Math.max(0, LEVELS.indexOf(level as (typeof LEVELS)[number]));
  const rows = load.kind === "ready" ? load.states.filter((s) => s.middle[i] != null && !isWithheld(s)) : [];
  const withheld = load.kind === "ready" ? load.states.filter(isWithheld) : [];
  const year = load.kind === "ready" ? `July ${load.wageYear} to June ${load.wageYear + 1}` : "";
  const states: MapState[] = rows
    .map((s) => ({ state: s.state, n: s.middle[i]!, certified: 0, denied: 0 }))
    .sort((a, b) => b.n - a.n);
  const byState = new Map(rows.map((s) => [s.state, s]));
  const hatched: MapState[] = withheld.map((s) => ({ state: s.state, n: 0, certified: 0, denied: 0, withheld: noFigure(s) }));
  const drawn = [...states, ...hatched];
  const say = (m: MapState) => {
    const s = byState.get(m.state)!;
    const spread = s.areas > 1 && s.low[i] !== s.high[i] ? `, from ${usd(s.low[i]!)} to ${usd(s.high[i]!)} across its ${s.areas} areas` : "";
    const high = s.highWage ? ` DOL prints only "High Wage" for ${s.highWage} more area${s.highWage === 1 ? "" : "s"} there, left out of this figure.` : "";
    return `Level ${level} is ${usd(m.n)} a year in the middle area${spread}.${high}`;
  };
  const breaks = quarterBreaks(states.map((s) => s.n));
  const top = states[0];
  const bottom = states[states.length - 1];
  const left = load.kind === "ready" && load.states.some((r) => r.highWage) ? ' Areas DOL marks "High Wage" aren\'t in these figures.' : "";
  const measure: MapMeasure | undefined = drawn.length
    ? {
        breaks,
        legend: states.length
          ? [
              { step: 0, text: `Under ${short(breaks[0])}` },
              { step: 1, text: `${short(breaks[0])} to ${short(breaks[1])}` },
              { step: 2, text: `${short(breaks[1])} to ${short(breaks[2])}` },
              { step: 3, text: `${short(breaks[2])} and up` },
            ]
          : [],
        say,
        headline:
          top && bottom
            ? `Level ${level} is highest in ${stateName(top.state)} at ${usd(top.n)} and lowest in ${stateName(bottom.state)} at ${usd(bottom.n)}, a year in each state's middle area.${left}`
            : `No state has a figure to show at level ${level}: DOL prints "High Wage" for most areas of each.`,
        short: (m) => (m.withheld ? "No figure" : short(m.n)),
      }
    : undefined;

  return (
    <section aria-labelledby="wage-map-title" className="mt-10">
      <h3 id="wage-map-title" className="font-heading text-lg font-bold">
        This job state by state
      </h3>{" "}
      {load.kind === "loading" ? (
        <p role="status" className="mt-2 text-base text-muted-foreground">
          Reading every state&apos;s wage areas…
        </p>
      ) : load.kind === "error" ? (
        <p role="status" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-base">
          <span>The map couldn&apos;t be read just now.</span>{" "}
          <button type="button" onClick={() => setAsk((n) => n + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>
            Try again
          </button>
        </p>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted-foreground">{`SOC ${soc}, DOL's wage table for ${year}, all industries. DOL sets a wage for each area inside a state, so each state shows its middle area. Hourly figures are shown as a year at 2,080 hours.`}</p>{" "}
          <ChoiceRow
            className="mt-3"
            label="Level"
            options={LEVELS.map((l) => ({ value: l, label: `Level ${l}` }))}
            value={level}
            onChange={setLevel}
          />{" "}
          {measure ? (
            <EntityStateMap
              className="mt-4"
              eras={[{ id: "wage", label: "", choice: "", total: drawn.length, states: drawn }]}
              label={`Level ${level} yearly wage by state, ${year}`}
              measure={measure}
            />
          ) : (
            <p className="mt-3 text-base">DOL publishes no wage for this job at that level.</p>
          )}{" "}
          {drawn.length > 0 ? <StateTable key={level} level={level} states={[...states.map((m) => byState.get(m.state)!), ...withheld]} index={i} /> : null}
        </>
      )}
    </section>
  );
}

/** The map's figures as a table, highest first, in the pager's short pages. A phone folds the range under the state. */
function StateTable({ level, states, index }: { level: string; states: StateLevels[]; index: number }) {
  const top = useRef<HTMLDivElement>(null);
  const pg = usePagedRows(states, { narrow: 10, options: LIST_SIZE_OPTIONS });
  const say = (v: (number | null)[]) => (v[index] == null ? "—" : usd(v[index]!));
  return (
    <div ref={top} className="mt-4 scroll-mt-24">
      <table className="w-full text-left text-base">
        <caption className="sr-only">{`Level ${level} yearly wage by state, highest first`} </caption>
        <thead>
          <tr className="border-b-2 border-border text-sm text-muted-foreground">
            <th className="py-2 pr-3 font-bold">State </th>
            <th className="py-2 text-right font-bold sm:pr-3">{`Level ${level}, a year`} </th>
            <th className="py-2 pr-3 text-right font-bold max-sm:hidden">Lowest area </th>
            <th className="py-2 text-right font-bold max-sm:hidden">Highest area </th>
          </tr>
        </thead>
        <tbody>
          {pg.shown.map((s) =>
            isWithheld(s) ? (
              <tr key={s.state} className="border-b border-border/60 align-top">
                <td colSpan={4} className="py-2">
                  {stateName(s.state)}{" "}
                  <span className="block text-sm text-muted-foreground">{noFigure(s)}</span>
                </td>
              </tr>
            ) : (
            <tr key={s.state} className="border-b border-border/60 align-top">
              <td className="py-2 pr-3">
                {stateName(s.state)}{" "}
                {s.highWage ? <span className="block text-sm text-muted-foreground">{`${s.highWage} more area${s.highWage === 1 ? "" : "s"} marked "High Wage"`}</span> : null}{" "}
                <span className="block text-sm text-muted-foreground sm:hidden">{`${say(s.low)} to ${say(s.high)} across ${s.areas} area${s.areas === 1 ? "" : "s"}`}</span>
              </td>
              <td className="py-2 text-right font-heading font-bold tabular-nums sm:pr-3">{say(s.middle)} </td>
              <td className="py-2 pr-3 text-right tabular-nums max-sm:hidden">{say(s.low)} </td>
              <td className="py-2 text-right tabular-nums max-sm:hidden">{say(s.high)} </td>
            </tr>
            ),
          )}
        </tbody>
      </table>{" "}
      <Pagination
        page={pg.page}
        pageCount={pg.pageCount}
        onPage={pg.setPage}
        total={states.length}
        perPage={pg.perPage}
        noun="states"
        label="Pages of the state table"
        scrollTo={top}
        per={pg.per}
        className="mt-4"
      />
    </div>
  );
}
