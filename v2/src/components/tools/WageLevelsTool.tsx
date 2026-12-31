"use client";

import { Fragment, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { WarningIcon } from "@phosphor-icons/react";

import { Label } from "@/components/ui/label";
import { SelectedInFull } from "@/components/tools/SelectedInFull";
import { ChoiceRow } from "@/components/ui/choice-row";
import { useFormDomSync } from "@/hooks/useFormDomSync";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { seriesYearFor, type WageLevel } from "@/lib/wageLevels";
import { easternDay } from "@/lib/time";
import { SOC_CODE_RE } from "@/lib/socCode";
import { buttonVariants } from "@/components/ui/button";
import { FoldedFigures } from "@/components/ui/phone-table";
import { ScrollBox } from "@/components/ui/scroll-box";
import { WageAcrossAreas } from "@/components/tools/WageAcrossAreas";
import { WageStateMap } from "@/components/tools/WageStateMap";
import { SocCodeText } from "@/components/data/SocCodeText";
import { SocPicker } from "@/components/soc/SocPicker";
import { AreaLoadFailure, areaPlaceholder, useWageAreas } from "@/components/tools/WageAreas";
import { LevelEstimator } from "@/components/tools/LevelEstimator";
import { cn } from "@/lib/utils";
import { WageProposalTable } from "@/components/tools/WageProposalTable";
import { KeepWhole } from "@/components/ui/keep-whole";
import { dataFetch } from "@/lib/net/dataFetch";
import { FoldCaret } from "@/components/data/Fold";
import { FIELD_BOX } from "@/lib/fieldBox";
import { wageYearLabel } from "@convex/lib/months";

/**
 * The four prevailing wage levels for one occupation in one area, read live
 * from DOL's wage search through this site's cached route. Three inputs
 * (state, area, SOC code) and a series year; the answer is DOL's four
 * figures with the series they belong to and a link to DOL's own page.
 * Nothing is computed here.
 */

const SELECT = `mt-1.5 w-full ${FIELD_BOX}`;
const usd = (n: number, digits = 0) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: digits, minimumFractionDigits: digits });

type Result =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "levels"; levels: WageLevel[]; seriesYear: number; soc: string; areaLabel: string; source: string; fromFile: boolean }
  | { kind: "none"; message: string }
  | { kind: "error"; message: string };

interface StoredYear {
  wageYear: number;
  levels: (number | null)[];
  /** Yearly, whichever way DOL published the row (src/lib/db/reference.ts). */
  yearly: (number | null)[];
  label: string | null;
  /** A year read under a 2010 code BLS maps to this job (lib/socCrosswalk.ts). */
  asCode?: string;
  asTitle?: string;
}

interface History {
  alc: StoredYear[];
  edc: StoredYear[];
  market: { series: string; median: number | null; p25: number | null; p75: number | null; employment: number | null } | null;
  /** Why some years carry a 2010 code; null when none do. */
  codeNote?: string | null;
}

/** DOL's guidance names each level by the experience it describes. */
const LEVEL_WORDS: Record<WageLevel["level"], string> = { I: "Entry", II: "Qualified", III: "Experienced", IV: "Fully competent" };
const GHOST_WIDTHS = [52, 66, 82, 100];

/**
 * The four levels as a ladder of bars, each as long as its yearly figure
 * against Level IV. Before a lookup it is drawn hatched, so the frame shows
 * what the tool answers rather than an empty form.
 */
function WageLadder({ levels, mark }: { levels: WageLevel[] | null; mark?: WageLevel["level"] | null }) {
  const top = levels ? Math.max(...levels.map((l) => l.yearly)) : 0;
  const rows = levels ?? (["I", "II", "III", "IV"] as const).map((level) => ({ level, hourly: 0, yearly: 0 }));
  return (
    <ol className="space-y-2" aria-label={levels ? "DOL's four wage levels" : "The four levels, once looked up"}>
      {rows.map((l, i) => (
        <Fragment key={l.level}>
        <li
          aria-current={mark === l.level ? "true" : undefined}
          className={cn(
            mark === l.level ? "outline outline-2 outline-offset-4 outline-foreground" : "",
            levels
              ? // Under 768px: the level's name on the left, its figure on the right, the bar under both. Beside the
                // bar, the figure had no room on a phone and ran out of the box (30px past it at 320).
                "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 md:grid-cols-[9rem_minmax(0,1fr)] md:gap-3 [&>*]:min-w-0"
              : "grid grid-cols-[9rem_minmax(0,1fr)] items-center gap-3 [&>*]:min-w-0",
          )}
        >
          <span className="leading-tight">
            <span className="block font-heading text-base font-bold">Level {l.level}</span>{" "}
            <span className="block text-sm text-muted-foreground">{LEVEL_WORDS[l.level]}</span>{" "}
            {mark === l.level ? <span className="mt-1 inline-block bg-primary px-1.5 text-sm font-bold text-primary-foreground">{"Likely for this job"}</span> : null}
          </span>{" "}
          {levels ? (
            <span className="contents md:flex md:items-center md:gap-3">
              <span
                aria-hidden="true"
                className="order-3 col-span-2 h-4 w-[calc(var(--bar)*1%)] border-input bg-primary border md:order-none md:h-9 md:w-[calc(var(--bar)*0.7%)] md:shrink-0"
                style={{ "--bar": Math.max(8, (l.yearly / top) * 100) } as CSSProperties}
              />{" "}
              <span className="whitespace-nowrap text-right md:text-left">
                <span className="block font-heading text-lg font-bold tabular-nums">{usd(l.yearly)}</span>{" "}
                <span className="block font-mono text-sm tabular-nums text-muted-foreground">{usd(l.hourly, 2)} an hour</span>
              </span>
            </span>
          ) : (
            <span
              aria-hidden="true"
              className="block h-9 border-dashed border-data-good-ink text-chart-green bg-hatch border"
              style={{ width: `${GHOST_WIDTHS[i]}%` }}
            />
          )}
        </li>{" "}
        </Fragment>
      ))}
    </ol>
  );
}

function YearTable({ years, caption }: { years: StoredYear[]; caption: string }) {
  return (
    <ScrollBox cue label={caption}>
      <table className="pin-first w-full text-left text-base max-sm:text-sm sm:min-w-[32rem]">
        <caption className="sr-only">{caption}{" "}</caption>
        <thead>
          <tr className="border-b-2 border-border text-sm text-muted-foreground">
            <th className="py-2 pr-4 font-bold max-sm:pr-2">Wage year{" "}</th>
            {["I", "II", "III", "IV"].map((l, i) => (
              <th key={l} className={`py-2 pr-4 text-right font-bold max-sm:pr-2 ${i > 1 ? "max-sm:hidden" : ""}`}>
                {`Level ${l}`}{" "}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...years].sort((a, b) => b.wageYear - a.wageYear || (a.asCode ?? "").localeCompare(b.asCode ?? "")).map((y) => (
            <tr key={`${y.wageYear}-${y.asCode ?? ""}`} className="border-b border-border/60">
              <td className="py-2 pr-4 tabular-nums max-sm:pr-2">
                {wageYearLabel(y.wageYear)}
                {y.asCode ? <span className="block text-sm text-muted-foreground">as {y.asCode}, {y.asTitle}</span> : null}
                <FoldedFigures items={y.yearly.slice(2).map((v, j) => ({ key: String(j), label: `Level ${["III", "IV"][j]}`, value: v != null ? usd(v) : "—" }))} />
              </td>
              {y.yearly.map((v, i) => (
                <td key={i} className={`py-2 pr-4 text-right tabular-nums max-sm:pr-2 ${i > 1 ? "max-sm:hidden" : ""}`}>
                  {v != null ? usd(v) : i === 0 && y.label ? y.label : "—"}{" "}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollBox>
  );
}

/** DOL's figures for one real job and place, drawn until the reader looks up their own. */
export interface WageExample {
  job: string;
  place: string;
  seriesYear: number;
  levels: WageLevel[];
}

const STATES = Object.entries(US_STATE_NAMES)
  .map(([code, name]) => ({ code, name }))
  .sort((a, b) => a.name.localeCompare(b.name));

export function WageLevelsTool({
  initialSoc = "",
  initialState = "",
  example = null,
}: {
  example?: WageExample | null;
  initialSoc?: string;
  /** A two-letter state to start on (a case's job state, from its job card's link); "" for none. */
  initialState?: string;
}) {
  const stateId = useId();
  const areaId = useId();
  const socId = useId();
  const currentSeries = useMemo(() => seriesYearFor(easternDay()), []);
  const [state, setState] = useState(initialState);
  const [seriesYear, setSeriesYear] = useState(currentSeries);
  const [area, setArea] = useState("");
  const [soc, setSoc] = useState(initialSoc);
  const [result, setResult] = useState<Result>({ kind: "idle" });
  // The level the estimate under the ladder gives this job, marked on the ladder; null until it has one.
  const [estimated, setEstimated] = useState<WageLevel["level"] | null>(null);
  const [history, setHistory] = useState<History | null>(null);
  // The year-by-year table reads separately from the four levels, so it says when it's still reading and when
  // it couldn't be read (it had stayed blank either way). Only the newest lookup's answer is kept.
  const [historyState, setHistoryState] = useState<"idle" | "loading" | "failed" | "done">("idle");
  const historyAsk = useRef({ id: 0, code: "", area: "" });
  // An iPhone's form script can fill the box without React hearing it, which
  // left the button disabled with a code on screen (Oct 4 2026, /perm-cases).
  const formRef = useFormDomSync({ soc: setSoc });

  const stateName = STATES.find((s) => s.code === state)?.name ?? "";
  const { areas, failure, retry } = useWageAreas(stateName, seriesYear, (list) => setArea(list[0] ? String(list[0].value) : ""));


  // What a press of the button still needs, first first. The button never greys out: a press with
  // something missing names it beside the button and puts the cursor on it (a disabled button said
  // nothing about why).
  const missing: { id: string; message: string } | null = !SOC_CODE_RE.test(soc.trim())
    ? { id: socId, message: "Type a job title and pick its code, or type the code." }
    : !state
      ? { id: stateId, message: "Pick the state the job is in." }
      : area === ""
        ? { id: areaId, message: "Pick the area the job is in." }
        : null;
  const [tried, setTried] = useState(false);

  function loadHistory(code: string, areaCode: string) {
    const ask = { id: historyAsk.current.id + 1, code, area: areaCode };
    historyAsk.current = ask;
    setHistory(null);
    setHistoryState("loading");
    dataFetch(`/api/wage-levels/history?soc=${encodeURIComponent(code)}&area=${areaCode}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: ({ ok?: boolean } & History) | null) => {
        if (historyAsk.current !== ask) return;
        if (!j?.ok) throw new Error("not ok");
        setHistory(j);
        setHistoryState("done");
      })
      .catch(() => {
        if (historyAsk.current === ask) setHistoryState("failed");
      });
  }

  async function lookUp(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (result.kind === "loading") return;
    if (missing) {
      setTried(true);
      document.getElementById(missing.id)?.focus();
      return;
    }
    setTried(false);
    setResult({ kind: "loading" });
    loadHistory(soc.trim(), area);
    try {
      const res = await dataFetch(`/api/wage-levels?soc=${encodeURIComponent(soc.trim())}&area=${area}&year=${seriesYear}`);
      const j = (await res.json().catch(() => null)) as { ok?: boolean; levels?: WageLevel[] | null; message?: string; soc?: string; seriesYear?: number; source?: string; from?: string } | null;
      if (!res.ok || !j?.ok) {
        setResult({ kind: "error", message: j?.message ?? "DOL couldn't be reached. Try again in a moment." });
        return;
      }
      if (!j.levels) {
        setResult({ kind: "none", message: j.message ?? "DOL publishes no wage for that occupation in that area." });
        return;
      }
      setResult({ kind: "levels", levels: j.levels, seriesYear: j.seriesYear ?? seriesYear, soc: j.soc ?? soc, areaLabel: areas?.find((a) => String(a.value) === area)?.label ?? area, source: j.source ?? "https://flag.dol.gov/wage-data/wage-search", fromFile: j.from === "file" });
    } catch {
      setResult({ kind: "error", message: "That didn't go through, which usually means the connection dropped." });
    }
  }

  return (
    <div className="object p-5 sm:p-8">
      {example && result.kind === "idle" ? (
        <div className="mb-6 border-b-2 border-border pb-6" data-answer="">
          <p className="max-w-3xl font-heading text-2xl font-bold leading-snug sm:text-3xl">
            <KeepWhole>{`For example, ${example.job} in ${example.place} start at ${usd(example.levels[0]!.yearly)} a year.`}</KeepWhole>
          </p>{" "}
          <div className="mt-4">
            <WageLadder levels={example.levels} />
          </div>{" "}
          <p className="mt-3 text-sm text-muted-foreground">
            DOL&apos;s published wage file, July {example.seriesYear} to June {example.seriesYear + 1}. Look up your own job below.
          </p>
        </div>
      ) : null}{" "}
      <form ref={formRef} onSubmit={lookUp} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0">
        <div>
          <Label htmlFor={socId}>Job title or SOC code</Label>{" "}
          <SocPicker id={socId} value={soc} onChange={setSoc} className={SELECT} />{" "}
          <p className="mt-1 text-sm text-muted-foreground">
            Type a job title and pick its code, or type the code from the wage request or the PERM.
          </p>
        </div>{" "}
        <div>
          <Label htmlFor={stateId}>State</Label>{" "}
          <select id={stateId} value={state} onChange={(e) => setState(e.target.value)} className={SELECT}>
            <option value="">Choose a state</option>
            {STATES.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </select>
        </div>{" "}
        <div>
          <Label htmlFor={areaId}>Area</Label>{" "}
          <select id={areaId} value={area} onChange={(e) => setArea(e.target.value)} className={SELECT} disabled={!areas || areas.length === 0}>
            {areaPlaceholder(stateName, areas, failure) ? <option value="">{areaPlaceholder(stateName, areas, failure)}</option> : null}
            {(areas ?? []).map((a) => (
              <option key={a.value} value={String(a.value)}>
                {a.label}
              </option>
            ))}
          </select>{" "}
          <SelectedInFull label={areas?.find((a) => String(a.value) === area)?.label} />{" "}
          <AreaLoadFailure failure={failure} retry={retry} />
        </div>{" "}
        <ChoiceRow
          className="sm:col-span-2 lg:col-span-4"
          label="Wage series"
          options={[currentSeries, currentSeries - 1, currentSeries - 2].map((y) => ({
            value: String(y),
            label: `July ${y} to June ${y + 1}`,
          }))}
          value={String(seriesYear)}
          onChange={(v) => setSeriesYear(Number(v))}
        />{" "}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:col-span-2 lg:col-span-4">
          <button
            type="submit"
            disabled={result.kind === "loading"}
            className={buttonVariants({ variant: "default", size: "lg" })}
          >
            {result.kind === "loading" ? "Asking DOL" : "Look up the four levels"}
          </button>{" "}
          {tried && missing ? (
            <p role="alert" className="text-base font-semibold text-destructive">
              {missing.message}
            </p>
          ) : null}
        </div>
      </form>

      {result.kind === "error" || result.kind === "none" ? (
        <p className="mt-5 flex items-start gap-2 border-2 border-data-warn bg-soft-wait p-3 text-sm">
          <WarningIcon size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" /> {result.message}
        </p>
      ) : null}

      {result.kind === "loading" || (result.kind === "idle" && !example) ? (
        <div className="mt-6 border-t-2 border-border pt-5">
          <WageLadder levels={null} />{" "}
          <p className="mt-3 text-sm text-muted-foreground">
            {result.kind === "loading" ? "Asking DOL for the four figures." : "Pick an occupation and an area: DOL's four levels for that job draw here, with the yearly and hourly figure for each."}
          </p>
        </div>
      ) : null}{" "}

      {result.kind === "levels" ? (
        <div className="mt-6">
          <p className="text-sm text-muted-foreground">
            {result.fromFile
              ? `SOC ${result.soc}, ${result.areaLabel}, the July ${result.seriesYear} to June ${result.seriesYear + 1} series. DOL's figures from its published wage file for that year: its live search didn't answer just now.`
              : `SOC ${result.soc}, ${result.areaLabel}, the July ${result.seriesYear} to June ${result.seriesYear + 1} series. DOL's figures, read just now.`}
          </p>{" "}
          <div className="mt-4">
            <WageLadder levels={result.levels} mark={estimated} />
          </div>{" "}
          <p className="mt-3 text-sm text-muted-foreground">
            Source:{" "}
            <a target="_blank" href={result.source} rel="noopener noreferrer" className="link">
              {result.fromFile ? "OFLC wage data downloads" : "OFLC wage search"}
            </a>
            <KeepWhole>
              {", all-industries OEWS. The level a case is set at depends on the job's requirements, which DOL " +
                "decides on the ETA-9141."}
            </KeepWhole>
          </p>{" "}
          <WageProposalTable levels={result.levels} />{" "}
          <LevelEstimator soc={result.soc} onLevel={setEstimated} />
        </div>
      ) : null}

      {result.kind === "levels" && historyState === "loading" ? (
        <p className="mt-8 text-base text-muted-foreground" role="status">
          Reading every wage year DOL has published for this job and area…
        </p>
      ) : null}
      {result.kind === "levels" && historyState === "failed" ? (
        <p className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-2 text-base" role="status">
          <span>The year-by-year table couldn&apos;t be read just now. The four levels above are DOL&apos;s current figures.</span>{" "}
          <button
            type="button"
            onClick={() => loadHistory(historyAsk.current.code, historyAsk.current.area)}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Try again
          </button>
        </p>
      ) : null}
      {history && (history.alc.length > 0 || history.market) ? (
        <div className="mt-8 space-y-6">
          {history.market?.median != null ? (
            <p className="max-w-3xl text-base leading-relaxed">
              <span className="font-bold">The market here: </span>
              employers in this area report paying everyone in this job typically{" "}
              <span className="font-heading text-xl font-bold tabular-nums">{usd(history.market.median)}</span>
              {history.market.p25 != null && history.market.p75 != null
                ? `, half of them between ${usd(history.market.p25)} and ${usd(history.market.p75)}`
                : ""}{" "}
              (BLS, {history.market.series}).
            </p>
          ) : null}
          {history.alc.length > 0 ? (
            <div>
              <h3 className="font-heading text-lg font-bold">Every wage year DOL has published, from its own tables</h3>{" "}
              <p className="mt-1 text-sm text-muted-foreground">
                A year at 2,080 hours, as DOL computes it. A determination keeps the figures of the year it was issued in.
              </p>{" "}
              <div className="mt-3">
                <YearTable years={history.alc} caption="DOL wage levels by wage year, all industries" />
              </div>
              {history.codeNote ? (
                <p className="mt-3 max-w-3xl text-sm text-muted-foreground">
                  <SocCodeText text={history.codeNote} />
                </p>
              ) : null}
            </div>
          ) : null}
          {history.edc.some((y) => y.levels.some((v) => v != null)) ? (
            <details className="group/fold bg-sage p-4 border-2 border-border">
              <summary className="cursor-pointer font-bold flex items-center gap-1.5">
                Universities and research employers (DOL&apos;s ACWIA table)
                {" "}
                <FoldCaret />
              </summary>{" "}
              <p className="mt-2 text-sm text-muted-foreground">
                Institutions of higher education and their related or affiliated nonprofits, and nonprofit and
                government research organizations, are set from this table instead (20 CFR 656.40(e)).
              </p>{" "}
              <div className="mt-3">
                <YearTable years={history.edc} caption="DOL wage levels by wage year, ACWIA institutions" />
              </div>
            </details>
          ) : null}
        </div>
      ) : null}

      {/* Every state, shaded: drawn from the occupation alone, before any area is picked. */}
      {SOC_CODE_RE.test(soc.trim()) ? <WageStateMap key={soc.trim()} soc={soc.trim()} startLevel={estimated ?? undefined} /> : null}{" "}

      {/* The state's every area comes after the looked-up area's own figures, its ladder and its years. */}
      {result.kind === "levels" && state ? (
        <WageAcrossAreas
          key={`${result.soc}-${state}`}
          soc={result.soc}
          state={state}
          stateName={stateName}
          startWage={result.levels.find((l) => l.level === "II")?.yearly ?? null}
          currentArea={area}
        />
      ) : null}
    </div>
  );
}
