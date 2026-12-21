"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { CheckIcon, LinkSimpleIcon } from "@phosphor-icons/react/ssr";

import { buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ownKey } from "@/components/community/timelineClient";
import { formatInt } from "@/lib/format";
import { PD_ANCHOR, parsePdPartial, pdSearch, showsFigure, type PdCohort, type PdIndex, type PdPick, type PdStepId } from "@/lib/priorityDateCohorts";
import { monthYear } from "@convex/lib/months";
import { keepWhole } from "@/components/ui/keep-whole";
import { dataFetch } from "@/lib/net/dataFetch";

/**
 * People with your priority date (N27 section Q.2, Nov 29 2026): pick a category, a country and a priority date month,
 * and see how many of the people who share it reported each step and how long each took. The pickers' lists load
 * first; a line loads when it's picked, so the page stays light. The address carries the pick, so a line can be shared.
 * Aggregates only: a step's share and days show from the build's floor of people, a count below it.
 */
const API = "/api/priority-date-cohorts";
const ANCHOR = PD_ANCHOR;
const selectCls =
  "mt-1.5 block h-11 w-full min-w-0 border-2 border-input bg-card px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const STEP_WORDS: Record<PdStepId, [string, string]> = {
  filed: ["I-485 filed", "I-485s filed"],
  ead: ["work permit", "work permits"],
  ap: ["travel document", "travel documents"],
  interview: ["interview", "interviews"],
  gc: ["green card", "green cards"],
};

type Line = { state: "idle" } | { state: "loading" } | { state: "error"; message: string } | { state: "ready"; floor: number; steps: PdIndex["steps"]; cohort: PdCohort | null };

export function PriorityDateCohorts() {
  const ids = { category: useId(), country: useId(), month: useId() };
  const [index, setIndex] = useState<PdIndex | null>(null);
  const [indexError, setIndexError] = useState<string | null>(null);
  const [pick, setPick] = useState<Partial<PdPick>>({});
  const [line, setLine] = useState<Line>({ state: "idle" });
  const [copied, setCopied] = useState(false);
  // The days and newest reports open for someone who has shared a timeline in this browser, or who skipped once.
  const [open, setOpen] = useState(true);
  useEffect(() => setOpen(Boolean(ownKey()) || skippedBefore()), []);
  const skip = () => {
    setOpen(true);
    try {
      window.localStorage.setItem(SKIP_KEY, "1");
    } catch {
      // A browser that keeps nothing asks again next visit; the skip still opens the detail now.
    }
  };

  // The pickers' lists, and a pick the address carried in.
  useEffect(() => {
    // A shared view names all three; a link from a bulletin line names its category and country.
    setPick(parsePdPartial(window.location.search));
    let live = true;
    dataFetch(API)
      .then(async (r) => ({ ok: r.ok, body: (await r.json()) as { ok: boolean; index?: PdIndex; message?: string } }))
      .then(({ ok, body }) => {
        if (!live) return;
        if (ok && body.ok && body.index) {
          const idx = body.index;
          setIndex(idx);
          // Keep only the parts of an address's pick the lists hold, so no picker shows a choice it doesn't offer.
          setPick((p) => keepKnown(p, idx));
        }
        else setIndexError(body.message ?? "These figures couldn't be read just now.");
      })
      .catch(() => live && setIndexError("These figures couldn't be read just now."));
    return () => {
      live = false;
    };
  }, []);

  const categories = useMemo(() => [...new Set(index?.lines.map((l) => l.category) ?? [])], [index]);
  const countries = useMemo(() => index?.lines.filter((l) => l.category === pick.category).map((l) => l.country) ?? [], [index, pick.category]);
  const months = useMemo(
    () => index?.lines.find((l) => l.category === pick.category && l.country === pick.country)?.months ?? [],
    [index, pick.category, pick.country],
  );
  const complete = pick.category && pick.country && pick.month ? (pick as PdPick) : null;

  // A complete pick loads its line and goes into the address, so the view can be shared.
  useEffect(() => {
    if (!complete) {
      setLine({ state: "idle" });
      return;
    }
    const search = pdSearch(complete);
    window.history.replaceState(null, "", `${window.location.pathname}${search}#${ANCHOR}`);
    let live = true;
    setLine({ state: "loading" });
    dataFetch(`${API}${search}`)
      .then(async (r) => ({ ok: r.ok, body: (await r.json()) as { ok: boolean; floor?: number; steps?: PdIndex["steps"]; cohort?: PdCohort | null; message?: string } }))
      .then(({ ok, body }) => {
        if (!live) return;
        if (ok && body.ok && body.floor !== undefined && body.steps) setLine({ state: "ready", floor: body.floor, steps: body.steps, cohort: body.cohort ?? null });
        else setLine({ state: "error", message: body.message ?? "These figures couldn't be read just now." });
      })
      .catch(() => live && setLine({ state: "error", message: "These figures couldn't be read just now." }));
    return () => {
      live = false;
    };
    // The pick's three parts are the whole dependency; `complete` is rebuilt each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complete?.category, complete?.country, complete?.month]);

  const copy = () => {
    void navigator.clipboard?.writeText(window.location.href).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    });
  };

  return (
    <section id={ANCHOR} className="mt-12 scroll-mt-24" aria-labelledby={`${ANCHOR}-h`}>
      <h2 id={`${ANCHOR}-h`} className="font-heading text-2xl font-bold sm:text-3xl">
        People with your priority date
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base text-muted-foreground">
        Pick your category, the country your green card is charged to and your priority date&apos;s month. You&apos;ll
        see how far the people who share it have got, from what they reported.
      </p>{" "}
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3 [&>*]:min-w-0">
        <div>
          <Label htmlFor={ids.category}>Category</Label>
          <select
            id={ids.category}
            className={selectCls}
            value={pick.category ?? ""}
            disabled={!index}
            onChange={(e) => setPick({ category: e.target.value || undefined })}
          >
            <option value="">Pick one</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>{" "}
        <div>
          <Label htmlFor={ids.country}>Country</Label>
          <select
            id={ids.country}
            className={selectCls}
            value={pick.country ?? ""}
            disabled={!index || !pick.category}
            onChange={(e) => setPick({ category: pick.category, country: e.target.value || undefined })}
          >
            <option value="">Pick one</option>
            {countries.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>{" "}
        <div>
          <Label htmlFor={ids.month}>Priority date month</Label>
          <select
            id={ids.month}
            className={selectCls}
            value={pick.month ?? ""}
            disabled={!index || !pick.country}
            onChange={(e) => setPick({ ...pick, month: e.target.value || undefined })}
          >
            <option value="">Pick one</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {monthYear(m)}
              </option>
            ))}
          </select>
        </div>
      </div>{" "}
      <div className="mt-6" aria-live="polite">
        {indexError ? <p className="text-base">{indexError}</p> : null}
        {line.state === "loading" ? <div className="skeleton-pulse h-40 w-full bg-tint" aria-label="Loading" /> : null}
        {line.state === "error" ? <p className="text-base">{line.message}</p> : null}
        {line.state === "ready" && complete ? (
          line.cohort ? (
            <CohortView cohort={line.cohort} floor={line.floor} steps={line.steps} gated={!open} onSkip={skip} />
          ) : (
            <p className="text-base">Nobody has reported a case with this priority date yet.</p>
          )
        ) : null}
      </div>{" "}
      {line.state === "ready" && line.cohort ? (
        <button
          type="button"
          onClick={copy}
          className="link mt-4 inline-flex min-h-[44px] items-center gap-2 text-base font-bold"
        >
          {copied ? <CheckIcon className="size-5" weight="bold" aria-hidden="true" /> : <LinkSimpleIcon className="size-5" weight="bold" aria-hidden="true" />}
          {copied ? "Link copied" : "Copy the link to this view"}
        </button>
      ) : null}
    </section>
  );
}

/** Where a skip is remembered: only in this browser. */
const SKIP_KEY = "pt-cohort-detail-skip";

function skippedBefore(): boolean {
  try {
    return window.localStorage.getItem(SKIP_KEY) === "1";
  } catch {
    return false;
  }
}

export function keepKnown(p: Partial<PdPick>, index: PdIndex): Partial<PdPick> {
  if (!p.category || !index.lines.some((l) => l.category === p.category)) return {};
  const line = index.lines.find((l) => l.category === p.category && l.country === p.country);
  if (!line) return { category: p.category };
  return p.month && line.months.includes(p.month) ? { category: p.category, country: p.country, month: p.month } : { category: p.category, country: p.country };
}

/**
 * The ask before the detail: each step's count shows at once, and its days and the newest reports open on sharing
 * your own dates or on Skip, one tap, never a wall. It sits in a result drawn after a pick, so nothing a search engine
 * reads is held back.
 */
function ShareFirst({ onSkip }: { onSkip: () => void }) {
  return (
    <div className="object mt-5 max-w-2xl p-5">
      <p className="font-heading text-lg font-bold">Share your dates to see how long each step took</p>{" "}
      <p className="mt-1 text-base leading-relaxed">
        {keepWhole("It takes a minute, with no account and no case number, and it's how these figures grow.")}
      </p>{" "}
      <div className="mt-4 flex flex-wrap gap-3">
        <a href="#share" className={buttonVariants()}>
          Add my dates
        </a>{" "}
        <button type="button" onClick={onSkip} className={buttonVariants({ variant: "outline" })}>
          Skip and show the days
        </button>
      </div>
    </div>
  );
}

function CohortView({
  cohort,
  floor,
  steps,
  gated = false,
  onSkip,
}: {
  cohort: PdCohort;
  floor: number;
  steps: PdIndex["steps"];
  gated?: boolean;
  onSkip?: () => void;
}) {
  const people = cohort.people;
  return (
    <div>
      <p className="text-lg leading-relaxed">
        {`${formatInt(people)} ${people === 1 ? "person" : "people"} reported a case with a priority date in ${monthYear(cohort.month)} (${cohort.category}, charged to ${cohort.country}).`}
      </p>{" "}
      <ol className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-5 [&>*]:min-w-0">
        {steps.map((s) => {
          const fig = cohort.steps.find((x) => x.id === s.id);
          const n = fig?.n ?? 0;
          const full = showsFigure(n, floor);
          return (
            <li key={s.id} className="bg-tint p-4">
              <p className="text-sm font-bold text-soft">{s.label}</p>{" "}
              <p className="mt-1 font-heading text-3xl font-bold leading-none tabular-nums">
                {formatInt(n)}{" "}
                <span className="text-base font-normal text-soft">{`of ${formatInt(people)}`}</span>
              </p>{" "}
              {full ? (
                <span className="mt-3 block h-3 w-full border-2 border-border bg-card" aria-hidden="true">
                  <span className="block h-full bg-chart-green" style={{ width: `${Math.round((n / people) * 100)}%` }} />
                </span>
              ) : null}{" "}
              {gated ? null : (
              <p className="mt-2 text-base leading-snug">
                {keepWhole(!full
                  ? n === 0
                    ? "None reported yet"
                    : `Count only, under ${floor} people`
                  : s.id === "filed"
                    ? fig?.medianMonth
                      ? `Half had filed by ${monthYear(fig.medianMonth)}`
                      : "Filing months not given"
                    : fig?.median !== null && fig?.median !== undefined
                      ? `Half within ${formatInt(fig.median)} days of filing the I-485`
                      : "Days not given")}
              </p>
              )}
            </li>
          );
        })}
      </ol>{" "}
      {gated && onSkip ? <ShareFirst onSkip={onSkip} /> : null}{" "}
      {!gated && cohort.newest.length > 0 ? (
        <div className="mt-5">
          <h3 className="font-heading text-lg font-bold">Newest reports</h3>{" "}
          <ul className="mt-2 grid grid-cols-1 gap-1 text-base sm:grid-cols-2 [&>*]:min-w-0">
            {cohort.newest.map((x) => (
              <li key={`${x.month}-${x.step}`}>
                <span className="font-bold">{monthYear(x.month)}</span>
                {`: ${formatInt(x.count)} ${STEP_WORDS[x.step][x.count === 1 ? 0 : 1]}`}
              </li>
            ))}
          </ul>
        </div>
      ) : null}{" "}
      <p className="mt-5 max-w-2xl text-sm text-soft">
        {`From the cases people reported, merged so each person counts once. A step's share and days show once ${floor} people have reached it. A step with fewer shows its count only, so no one person's dates show.`}
      </p>
    </div>
  );
}
