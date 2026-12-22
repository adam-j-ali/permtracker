"use client";

import { useId, useRef, useState } from "react";

import { Label } from "@/components/ui/label";
import type { CountyWageArea } from "@/lib/db/reference";
import { dataFetch } from "@/lib/net/dataFetch";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { cn } from "@/lib/utils";

const SELECT =
  "mt-1.5 min-h-11 w-full min-w-0 border-2 border-input bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

const STATES = Object.entries(US_STATE_NAMES).sort((a, b) => a[1].localeCompare(b[1]));

type Held = { wageYear: number | null; counties: CountyWageArea[] };

/** One place: its state, then the county from that state's list. */
function usePlace() {
  const [state, setState] = useState("");
  const [held, setHeld] = useState<Held | "failed" | null>(null);
  const [county, setCounty] = useState("");
  // The state asked for last: a slower answer for another one is dropped.
  const asked = useRef("");

  async function pickState(next: string) {
    asked.current = next;
    setState(next);
    setCounty("");
    setHeld(null);
    if (!next) return;
    try {
      const res = await dataFetch(`/api/wage-areas?counties=${next}`);
      const j = (await res.json()) as { ok?: boolean } & Held;
      if (!res.ok || !j.ok) throw new Error(String(res.status));
      if (asked.current === next) setHeld({ wageYear: j.wageYear, counties: j.counties });
    } catch {
      if (asked.current === next) setHeld("failed");
    }
  }

  const list = held && held !== "failed" ? held.counties : [];
  const at = list.find((c) => c.county === county) ?? null;
  return { state, pickState, held, county, setCounty, list, at };
}

function PlaceFields({ legend, place }: { legend: string; place: ReturnType<typeof usePlace> }) {
  const stateId = useId();
  const countyId = useId();
  return (
    <fieldset className="grid min-w-0 grid-cols-1 gap-3 [&>*]:min-w-0">
      <legend className="mb-2 text-base font-bold">{legend}</legend>
      <div>
        <Label htmlFor={stateId}>State</Label>{" "}
        <select id={stateId} value={place.state} onChange={(e) => void place.pickState(e.target.value)} className={SELECT}>
          <option value="">{"Choose a state "}</option>
          {STATES.map(([code, name]) => (
            <option key={code} value={code}>
              {`${name} `}
            </option>
          ))}
        </select>
      </div>{" "}
      <div>
        <Label htmlFor={countyId}>County</Label>{" "}
        <select id={countyId} value={place.county} onChange={(e) => place.setCounty(e.target.value)} className={SELECT} disabled={place.list.length === 0}>
          <option value="">
            {!place.state ? "Pick the state first " : place.held === null ? "Reading the counties " : place.list.length === 0 ? "No counties to show " : "Choose a county "}
          </option>
          {place.list.map((c) => (
            <option key={c.county} value={c.county}>
              {`${c.county} `}
            </option>
          ))}
        </select>{" "}
        {place.held === "failed" ? (
          <p className="mt-2 text-base" role="alert">
            The counties couldn&apos;t be read just now.{" "}
            <button type="button" className="link min-h-11" onClick={() => void place.pickState(place.state)}>
              Try again
            </button>
          </p>
        ) : null}
      </div>
    </fieldset>
  );
}

/** Whether two counties sit in one DOL wage area, with the area's name: a fact from DOL's wage files and no more. */
export function SameWageArea({ className }: { className?: string }) {
  const headingId = useId();
  const first = usePlace();
  const second = usePlace();
  const a = first.at;
  const b = second.at;
  const year = first.held && first.held !== "failed" ? first.held.wageYear : null;
  return (
    <section aria-labelledby={headingId} className={cn("object p-5 sm:p-8", className)}>
      <h2 id={headingId} className="font-heading text-2xl font-bold">
        Are two places in the same wage area?
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base text-muted-foreground">
        DOL sets prevailing wages by area, and each county belongs to one. Pick two counties.
      </p>{" "}
      <div className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2 [&>*]:min-w-0">
        <PlaceFields legend="First place" place={first} />{" "}
        <PlaceFields legend="Second place" place={second} />
      </div>{" "}
      <div aria-live="polite" className="mt-5">
        {a && b ? (
          <>
            <p className="font-heading text-xl font-bold">{a.area === b.area ? "Yes, the same wage area." : "No, two different wage areas."}</p>{" "}
            <p className="mt-2 text-base leading-relaxed">
              {a.area === b.area
                ? `Both counties are in DOL's ${a.areaName} area.`
                : `${a.county} is in DOL's ${a.areaName} area. ${b.county} is in the ${b.areaName} area.`}
              {year ? ` From DOL's wage files for July ${year} to June ${year + 1}.` : ""}
            </p>
          </>
        ) : null}
      </div>
    </section>
  );
}
