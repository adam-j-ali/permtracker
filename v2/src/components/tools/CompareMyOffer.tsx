"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import type { WageOption } from "@/lib/db/publicData";
import { WageRuler } from "@/components/wages/WageRuler";
import { formatDollars } from "@/lib/format";
import { ChoiceRow } from "@/components/ui/choice-row";
import { FilterCombobox } from "@/components/ui/filter-combobox";
import { useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { socGroup } from "@/lib/socCode";
import { MIN_FOR_MEDIAN, placeOffer, type OfferPayload as Payload, type PlacedOffer as Placed } from "@/lib/wageStats";
import { HOURS_PER_YEAR } from "@/lib/wageFormat";
import { buttonVariants } from "@/components/ui/button";
import { ExampleLine } from "@/components/tools/ExampleLine";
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

/** A place among filings, with the ends of the ruler it's marked on. */
export type ShownOffer = Placed & { p5: number; p95: number };

export interface OfferExample {
  occupation: string;
  offer: number;
  shown: ShownOffer;
}

interface Props {
  occupations: readonly WageOption[];
  states: readonly WageOption[];
  /** A worked example, drawn until the reader places an offer. */
  example?: OfferExample | null;
}

/** One offer on the ruler of what others were paid. */
function OfferAnswer({ shown, offer, noun, who }: { shown: ShownOffer; offer: number; /** What the filings are, plural. */ noun: string; /** The job, and the state if one was picked. */ who: string }) {
  const [p25, p50, p75] = [shown.p25!, shown.p50!, shown.p75!];
  return (
    <>
      <p className="mt-2 font-heading text-2xl font-bold leading-tight sm:text-3xl">
        {`${formatDollars(offer)} is above about ${shown.percentile} of every 100`}
      </p>{" "}
      <WageRuler
        low={Math.min(shown.p5, offer)}
        high={Math.max(shown.p95, offer)}
        from={p25}
        to={p75}
        mark={offer}
        markClass="w-2 border-x border-foreground bg-primary"
        label={`${formatDollars(offer)} beside what others were paid: half were between ${formatDollars(p25)} and ${formatDollars(p75)}, the middle one ${formatDollars(p50)}`}
      />{" "}
      <p className="mt-2 text-base leading-relaxed">
        {`Half were between ${formatDollars(p25)} and ${formatDollars(p75)}, shaded. The middle one was ${formatDollars(p50)}.`}
      </p>{" "}
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        {`Against ${shown.n.toLocaleString("en-US")} ${noun} for ${who}, each as a yearly wage.`}
      </p>
    </>
  );
}

type Program = "lca" | "perm";
const PROGRAM: Record<Program, { api: string; name: string; noun: string; explorer: string }> = {
  lca: { api: "/api/lca-wages", name: "H-1B LCAs", noun: "certified LCAs", explorer: "/lca-wages" },
  perm: { api: "/api/perm-wages", name: "PERM offers", noun: "certified PERM cases", explorer: "/perm-wages#explore" },
};

/** The widths where the form and the answer stack (Tailwind's below-lg), and the motion setting. */
const STACKED = "(max-width: 1023px)";
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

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

export function CompareMyOffer({ occupations, states, example }: Props) {
  const ids = { soc: useId(), state: useId(), offer: useId() };
  const params = useUrlSearchParams();
  const [soc, setSoc] = useState(() => socFromLink(params, occupations));
  const [state, setState] = useState("");
  const [offer, setOffer] = useState("");
  const [unit, setUnit] = useState<"year" | "hour">("year");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Record<Program, ShownOffer | null | "thin"> | null>(null);

  // Below lg the answer sits above the form, so a new one is brought into view and given focus.
  const answer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = answer.current;
    if (!results || !box || !window.matchMedia?.(STACKED).matches) return;
    const still = window.matchMedia(REDUCED_MOTION).matches;
    box.scrollIntoView?.({ block: "start", behavior: still ? "auto" : "smooth" });
    box.focus({ preventScroll: true });
  }, [results]);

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
      const out = {} as Record<Program, ShownOffer | null | "thin">;
      await Promise.all(
        (Object.keys(PROGRAM) as Program[]).map(async (p) => {
          const r = await dataFetch(`${PROGRAM[p].api}?${qs.toString()}`);
          if (!r.ok) throw new Error(`${r.status}`);
          const payload = (await r.json()) as Payload;
          const placed = placeOffer(payload, annual);
          out[p] = placed
            ? { ...placed, p5: payload.stats.p5!, p95: payload.stats.p95! }
            : payload.stats.n < MIN_FOR_MEDIAN ? "thin" : null;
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
      <div className="grid grid-cols-1 gap-x-8 gap-y-8 [&>*]:min-w-0 lg:grid-cols-2">
      <div ref={answer} tabIndex={-1} data-answer className="lg:col-start-2 lg:row-start-1" aria-live="polite">
        {results && annual !== null ? (
          <div className="grid grid-cols-1 gap-5 [&>*]:min-w-0">
            {(Object.keys(PROGRAM) as Program[]).map((p) => {
              const r = results[p];
              const meta = PROGRAM[p];
              const who = `${occupationLabel}${state ? ` in ${state}` : ""}`;
              return (
                <div key={p} className="bg-tint p-5 border-2 border-border">
                  <p className={label}>{meta.name} </p>{" "}
                  {r === "thin" || r === null ? (
                    <p className="mt-3 text-base leading-relaxed">
                      Too few {meta.noun} for {who} to place an offer against: below {MIN_FOR_MEDIAN} filings a place in the ranking would move with a single case.
                    </p>
                  ) : (
                    <>
                      <OfferAnswer shown={r} offer={annual} noun={meta.noun} who={who} />{" "}
                      <IntentLink
                        href={`${meta.explorer}?soc=${encodeURIComponent(soc)}${state ? `&state=${encodeURIComponent(state)}` : ""}`}
                        className="link mt-3 inline-block"
                      >
                        See every wage for this job
                      </IntentLink>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        ) : example ? (
          <div className="bg-tint p-5 border-2 border-border">
            <ExampleLine className="mb-2">{`${example.occupation}, every state`}</ExampleLine>{" "}
            <OfferAnswer shown={example.shown} offer={example.offer} noun={PROGRAM.lca.noun} who={example.occupation} />{" "}
            <p className="mt-2 text-base text-soft">Enter your offer and this becomes yours.</p>
          </div>
        ) : null}
      </div>{" "}

      <form onSubmit={run} className="grid grid-cols-1 content-start gap-5 [&>*]:min-w-0 sm:grid-cols-2 lg:col-start-1 lg:row-start-1 lg:grid-cols-1">
        <div className="sm:col-span-2 lg:col-span-1">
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
        <div className="sm:col-span-2 flex flex-wrap items-center gap-4 lg:col-span-1">
          <button
            type="submit"
            disabled={busy}
            className={buttonVariants({ variant: "default", size: "lg" })}
          >
            {busy ? "Placing it…" : "Place my offer"}
          </button>{" "}
          <p className="text-sm text-muted-foreground">
            Your number stays in your browser. The site only fetches what others were paid for the occupation and state.
          </p>
        </div>
      </form>
      </div>{" "}

      {error ? (
        <p role="alert" className="mt-5 border-2 border-data-bad bg-soft-bad p-3 text-sm font-bold">{error}</p>
      ) : null}
    </div>
  );
}
