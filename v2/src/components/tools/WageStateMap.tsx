"use client";

import { useEffect, useState } from "react";

import { EntityStateMap, type MapMeasure } from "@/components/entities/EntityStateMap";
import { buttonVariants } from "@/components/ui/button";
import { ChoiceRow } from "@/components/ui/choice-row";
import { formatDollars } from "@/lib/format";
import { dataFetch } from "@/lib/net/dataFetch";
import type { StateLevels } from "@/lib/db/reference";
import type { MapState } from "@/lib/stateMap";
import { stateName } from "@/lib/usStateNames";

/**
 * One job's wage at a level, state by state: each state shaded by its middle wage area, with the lowest and highest
 * area said beside it. From the same stored tables as the areas list below; the areas themselves are there, state by
 * state, once a state is picked above.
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
  const rows = load.kind === "ready" ? load.states.filter((s) => s.middle[i] != null) : [];
  const year = load.kind === "ready" ? `July ${load.wageYear} to June ${load.wageYear + 1}` : "";
  const states: MapState[] = rows
    .map((s) => ({ state: s.state, n: s.middle[i]!, certified: 0, denied: 0 }))
    .sort((a, b) => b.n - a.n);
  const byState = new Map(rows.map((s) => [s.state, s]));
  const say = (m: MapState) => {
    const s = byState.get(m.state)!;
    const spread = s.areas > 1 && s.low[i] !== s.high[i] ? `, from ${usd(s.low[i]!)} to ${usd(s.high[i]!)} across its ${s.areas} areas` : "";
    return `Level ${level} is ${usd(m.n)} a year in the middle area${spread}.`;
  };
  const breaks = quarterBreaks(states.map((s) => s.n));
  const top = states[0];
  const bottom = states[states.length - 1];
  const measure: MapMeasure | undefined =
    top && bottom
      ? {
          breaks,
          legend: [
            { step: 0, text: `Under ${short(breaks[0])}` },
            { step: 1, text: `${short(breaks[0])} to ${short(breaks[1])}` },
            { step: 2, text: `${short(breaks[1])} to ${short(breaks[2])}` },
            { step: 3, text: `${short(breaks[2])} and up` },
          ],
          say,
          headline: `Level ${level} is highest in ${stateName(top.state)} at ${usd(top.n)} and lowest in ${stateName(bottom.state)} at ${usd(bottom.n)}, a year in each state's middle area.`,
          short: (m) => short(m.n),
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
          <p className="mt-1 text-sm text-muted-foreground">{`DOL's published wage table for ${year}, all industries, a year at 2,080 hours.`}</p>{" "}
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
              eras={[{ id: "wage", label: "", choice: "", total: states.length, states }]}
              label={`Level ${level} yearly wage by state, ${year}`}
              measure={measure}
            />
          ) : (
            <p className="mt-3 text-base">DOL publishes no wage for this job at that level.</p>
          )}
        </>
      )}
    </section>
  );
}
