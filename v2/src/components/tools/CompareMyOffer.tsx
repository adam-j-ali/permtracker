"use client";

import { useId, useMemo, useState } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import type { WageOption } from "@/lib/db/publicData";
import { OfferStrip } from "@/components/data/OfferStrip";
import { ChoiceRow } from "@/components/ui/choice-row";
import { FilterCombobox } from "@/components/ui/filter-combobox";
import { useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { socGroup } from "@/lib/socCode";
import { MIN_FOR_MEDIAN, placeOffer, type OfferPayload as Payload, type PlacedOffer as Placed } from "@/lib/wageStats";
import { ordinal } from "@/lib/firmRanks";
import { HOURS_PER_YEAR } from "@/lib/wageFormat";
import { buttonVariants } from "@/components/ui/button";
import { dataFetch } from "@/lib/net/dataFetch";
import { FIELD_BOX } from "@/lib/fieldBox";
import { AMOUNT_TEXT_MAX } from "@convex/lib/validation";

/**
 * Compare my offer: where a salary sits among what employers actually filed.
 *
 * THE OFFER NEVER LEAVES THE BROWSER. The two data routes take an occupation,
 * a state and a status and return a distribution: the five-point ladder, a
 * histogram and the counts clipped off either end. The reader's number is
 * placed in that histogram here, on the client, so the site holds no record
 * of what anyone was offered. That is also why the result is "about the Nth
 * percentile": a histogram bin is a range, and the position inside it is
 * interpolated.
 *
 * Two populations, both certified filings, both first-party: H-1B LCAs
 * (the wage attested for the H-1B role) and PERM cases (the wage offered on
 * the ETA-9089 for the permanent job). They differ, and the page says so
 * rather than blending them.
 */

const field =
  `w-full ${FIELD_BOX}`;
const label = "block text-sm font-bold text-muted-foreground";

interface Props {
  occupations: readonly WageOption[];
  states: readonly WageOption[];
}

type Program = "lca" | "perm";
const PROGRAM: Record<Program, { api: string; name: string; noun: string; explorer: string }> = {
  lca: { api: "/api/lca-wages", name: "H-1B LCAs", noun: "certified LCAs", explorer: "/lca-wages" },
  perm: { api: "/api/perm-wages", name: "PERM offers", noun: "certified PERM cases", explorer: "/perm-wages#explore" },
};

const UNITS = [
  { value: "year", label: "per year" },
  { value: "hour", label: "per hour" },
] as const;

/**
 * The occupation a link names (`?soc=15-1252`, from an occupation's page), if this tool lists it.
 * Matched in the seven-character form, so a dotted code from DOL's files finds it too.
 */
function socFromLink(params: URLSearchParams, occupations: readonly WageOption[]): string {
  const raw = params.get("soc") ?? "";
  const code = socGroup(raw) ?? raw;
  return occupations.some((o) => o.value === code) ? code : "";
}

export function CompareMyOffer({ occupations, states }: Props) {
  const ids = { soc: useId(), state: useId(), offer: useId() };
  const params = useUrlSearchParams();
  const [soc, setSoc] = useState(() => socFromLink(params, occupations));
  const [state, setState] = useState("");
  const [offer, setOffer] = useState("");
  const [unit, setUnit] = useState<"year" | "hour">("year");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Record<Program, Placed | null | "thin"> | null>(null);

  const annual = useMemo(() => {
    const v = Number(offer.replace(/[^0-9.]/g, ""));
    if (!(v > 0)) return null;
    return unit === "hour" ? v * HOURS_PER_YEAR : v;
  }, [offer, unit]);

  const occupationLabel = occupations.find((o) => o.value === soc)?.label ?? "this occupation";
  // A code typed ("15-1252") finds its title too.
  const occupationOptions = useMemo(
    () => occupations.map((o) => ({ value: o.value, label: o.label, keywords: o.value })),
    [occupations],
  );

  async function run(e: { preventDefault: () => void }) {
    e.preventDefault();
    // The button never greys out; a press with something missing says what and puts the cursor there.
    if (!soc) {
      setError("Pick the occupation first.");
      document.getElementById(ids.soc)?.focus();
      return;
    }
    if (annual === null) {
      setError("Enter the offer as a number, like 145000.");
      document.getElementById(ids.offer)?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ soc, status: "certified" });
      if (state) qs.set("state", state);
      const out = {} as Record<Program, Placed | null | "thin">;
      await Promise.all(
        (Object.keys(PROGRAM) as Program[]).map(async (p) => {
          const r = await dataFetch(`${PROGRAM[p].api}?${qs.toString()}`);
          if (!r.ok) throw new Error(`${r.status}`);
          const payload = (await r.json()) as Payload;
          const placed = placeOffer(payload, annual);
          out[p] = placed ?? (payload.stats.n < MIN_FOR_MEDIAN ? "thin" : null);
        }),
      );
      setResults(out);
    } catch {
      setError("The wage data didn't load. Try again in a moment.");
      setResults(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ph-no-capture object p-5 sm:p-8" data-ph-no-capture>
      <form onSubmit={run} className="grid grid-cols-1 gap-5 [&>*]:min-w-0 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor={ids.soc} className={label}>Occupation </label>{" "}
          {/* Hundreds of occupations: a box you can type a title or a code into, the pick shown whole. */}
          <FilterCombobox
            id={ids.soc}
            noun="occupations"
            placeholder="Choose the occupation"
            options={occupationOptions}
            value={soc}
            onChange={(v) => {
              setSoc(v);
              setError(null);
            }}
            className={`${field} mt-1.5`}
          />
        </div>{" "}
        <div>
          <label htmlFor={ids.state} className={label}>Worksite state </label>{" "}
          <select id={ids.state} value={state} onChange={(e) => setState(e.target.value)} className={`${field} mt-1.5`}>
            <option value="">Every state</option>
            {states.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </div>{" "}
        <div>
          <label htmlFor={ids.offer} className={label}>Your offer </label>{" "}
          <div className="mt-1.5 flex flex-wrap gap-2">
            <input
              maxLength={AMOUNT_TEXT_MAX}
              id={ids.offer}
              inputMode="decimal"
              autoComplete="off"
              placeholder="145000"
              value={offer}
              onChange={(e) => setOffer(e.target.value)}
              className={`${field} min-w-0 flex-1 basis-40`}
            />{" "}
            <ChoiceRow label="Paid" hideLabel options={UNITS} value={unit} onChange={setUnit} />
          </div>
        </div>{" "}
        <div className="sm:col-span-2 flex flex-wrap items-center gap-4">
          <button
            type="submit"
            disabled={busy}
            className={buttonVariants({ variant: "default", size: "lg" })}
          >
            {busy ? "Placing it…" : "Place my offer"}
          </button>{" "}
          <p className="text-sm text-muted-foreground">
            Your number stays in your browser. The site only fetches the distribution for the occupation and state.
          </p>
        </div>
      </form>{" "}

      {error ? (
        <p role="alert" className="mt-5 border-2 border-data-bad bg-soft-bad p-3 text-sm font-bold">{error}</p>
      ) : null}{" "}

      {!results ? (
        <div className="mt-8 grid grid-cols-1 gap-5 [&>*]:min-w-0 md:grid-cols-2" aria-hidden="true">
          {(Object.keys(PROGRAM) as Program[]).map((p) => (
            <div key={p} className="border-2 border-dashed border-foreground/30 bg-background p-5">
              <p className={label}>{PROGRAM[p].name} </p>{" "}
              <OfferStrip placed={null} offer={null} />{" "}
              <p className="mt-2 text-sm text-muted-foreground">Where the offer falls among {PROGRAM[p].noun} for the job.</p>
            </div>
          ))}
        </div>
      ) : null}{" "}

      {results && annual !== null ? (
        <div className="mt-8 grid grid-cols-1 gap-5 [&>*]:min-w-0 md:grid-cols-2" aria-live="polite">
          {(Object.keys(PROGRAM) as Program[]).map((p) => {
            const r = results[p];
            const meta = PROGRAM[p];
            return (
              <div key={p} className="bg-sage p-5 border-2 border-border">
                <p className={label}>{meta.name} </p>{" "}
                {r === "thin" || r === null ? (
                  <p className="mt-3 text-base leading-relaxed">
                    Too few {meta.noun} for {occupationLabel}{state ? ` in ${state}` : ""} to place an offer against: below {MIN_FOR_MEDIAN} filings a place in the ranking would move with a single case.
                  </p>
                ) : (
                  <>
                    <p className="mt-3 font-heading text-4xl font-bold tracking-tight">
                      {ordinal(r.percentile)} <span className="text-lg font-bold text-muted-foreground">percentile</span>
                    </p>{" "}
                    <OfferStrip placed={r} offer={annual} />{" "}
                    <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                      Against {r.n.toLocaleString("en-US")} {meta.noun} for {occupationLabel}
                      {state ? ` in ${state}` : ""}, each as a yearly wage.
                    </p>{" "}
                    <IntentLink
                      href={`${meta.explorer}?soc=${encodeURIComponent(soc)}${state ? `&state=${encodeURIComponent(state)}` : ""}`}
                      className="link mt-3 inline-block"
                    >
                      See the whole distribution
                    </IntentLink>
                  </>
                )}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
