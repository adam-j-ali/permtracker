"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowRightIcon, ScalesIcon, WarningIcon } from "@phosphor-icons/react";

import { ChartTips } from "@/components/data/ChartTips";
import { FoldCaret } from "@/components/data/Fold";
import { DateInput } from "@/components/forms/DateInput";
import { Label } from "@/components/ui/label";
import { rangeText, roundPeople } from "@/components/tools/GreenCardLine";
import { formatAsOf, formatMonth } from "@/lib/dolFormat";
import { LINE_COUNTRIES, LINE_COUNTRY_LABEL, type LineResult, type LineSnapshot } from "@/lib/greenCardLine";
import { compareLines, plausibleRange, type Fewer } from "@/lib/greenCardLineCompare";
import type { CountryKey } from "@/lib/perm";
import { cutoffZones, placeInLineHref } from "@/lib/placeInLine";
import { CutoffBar, CutoffKey } from "@/components/tools/placeInLine/CutoffBar";
import { cn } from "@/lib/utils";
import { KeepWhole } from "@/components/ui/keep-whole";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { FIELD_BOX } from "@/lib/fieldBox";
import { cutoffLabel } from "@convex/lib/perm/calculators/priorityDate";

const SELECT_CLASS =
  `mt-2 block w-full ${FIELD_BOX}`;
const EYEBROW_CLASS = "text-sm font-semibold text-muted-foreground";

const LINE_NAME = { EB2: "EB-2", EB3: "EB-3" } as const;
type Pair = keyof typeof LINE_NAME;

export interface Eb2VsEb3Props {
  snapshot: LineSnapshot;
  defaultCountry?: CountryKey;
  /** `YYYY-MM-DD`, decided on the server so the client draws the same bar. */
  today: string;
  className?: string;
}

/**
 * EB-2 and EB-3 for one country and one priority date, side by side: what the
 * bulletin prints for each, and how many people stand ahead in each. Names a
 * line as having fewer ahead only when the ranges don't overlap
 * (`lib/greenCardLineCompare.ts`). People, not waits: each card prints the
 * visas its line got last year and doesn't divide by them.
 */
export function Eb2VsEb3({ snapshot, defaultCountry = "india", today, className }: Eb2VsEb3Props) {
  const uid = useId();
  const [country, setCountry] = useState<CountryKey>(defaultCountry);
  const [priorityDate, setPriorityDate] = useState("");
  // Nothing is written to the URL until it has been read (see GreenCardLine).
  const [ready, setReady] = useState(false);

  // Read ?country=&pd= after mount so the page stays static.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const k = q.get("country");
    if (k && (LINE_COUNTRIES as readonly string[]).includes(k)) setCountry(k as CountryKey);
    const pd = q.get("pd");
    if (pd && /^\d{4}-\d{2}-\d{2}$/.test(pd)) setPriorityDate(pd);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const q = new URLSearchParams({ country });
    if (priorityDate) q.set("pd", priorityDate);
    window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}`);
  }, [ready, country, priorityDate]);

  const cmp = useMemo(
    () => (priorityDate ? compareLines(country, priorityDate, snapshot) : null),
    [country, priorityDate, snapshot],
  );

  return (
    <div className={cn("object", className)}>
      <div className="border-b-2 border-border p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <ScalesIcon className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
          <h2 className={SECTION_TITLE}>Compare the two lines</h2>
        </div>{" "}
        <div className="mt-6 grid grid-cols-1 gap-4 [&>*]:min-w-0 sm:grid-cols-2">
          <div>
            <Label htmlFor={`${uid}-country`} className="text-sm font-bold">
              Country of chargeability
            </Label>
            <select
              id={`${uid}-country`}
              value={country}
              onChange={(e) => setCountry(e.target.value as CountryKey)}
              className={SELECT_CLASS}
            >
              {LINE_COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {LINE_COUNTRY_LABEL[c]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor={`${uid}-pd`} className="text-sm font-bold">
              Priority date
            </Label>
            <DateInput id={`${uid}-pd`} value={priorityDate} onChange={(e) => setPriorityDate(e.target.value)} className="mt-2" />
          </div>
        </div>
      </div>

      {!cmp ? (
        <ThisMonth snapshot={snapshot} country={country} today={today} />
      ) : (
        <>
          <Verdict fewer={cmp.fewer} cmp={cmp} priorityDate={priorityDate} country={country} />
          <div className="border-b-2 border-border p-6 sm:p-8">
            <TwoBars snapshot={snapshot} country={country} priorityDate={priorityDate} today={today} />
          </div>
          <RangeRows cmp={cmp} />
          <div className="grid grid-cols-1 [&>*]:min-w-0 md:grid-cols-2">
            {(["EB2", "EB3"] as const).map((line) => (
              <LineCard
                key={line}
                line={line}
                result={cmp[line]}
                snapshot={snapshot}
                country={country}
                priorityDate={priorityDate}
                fewer={cmp.fewer === line}
              />
            ))}
          </div>
          <details className="group group/fold border-t-2 border-border p-6 sm:p-8">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 font-heading text-lg font-bold marker:content-none [&::-webkit-details-marker]:hidden">
              <span>Before thinking about switching lines</span>{" "}
              <FoldCaret />
            </summary>
            <div className="mt-3 max-w-3xl space-y-3 text-base leading-relaxed text-soft">
              <p>
                <KeepWhole>
                  {"A second I-140 in the other category can be filed on the same certified PERM when the job's " +
                    "requirements support it, and it keeps the original priority date under 8 CFR 204.5(e)."}
                </KeepWhole>{" "}
                <IntentLink href="/guides/eb2-vs-eb3-perm" className="link">
                  <KeepWhole>{"EB-2 vs EB-3 on a PERM"}</KeepWhole>
                </IntentLink>{" "}
                covers what decides the category and what a downgrade keeps.
              </p>{" "}
              <p>
                Fewer people ahead isn&apos;t the same as a shorter wait. The two lines got different numbers of green
                cards last year, printed on each card, and spillover moves both from year to year.
              </p>
            </div>
          </details>{" "}
          <details className="group group/fold border-t-2 border-border p-6 sm:p-8">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 font-heading text-lg font-bold marker:content-none [&::-webkit-details-marker]:hidden">
              <span>What this leaves out</span>{" "}
              <FoldCaret />
            </summary>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-relaxed text-soft">
              <li>PERMs still at the Department of Labor with earlier priority dates.</li>{" "}
              <li>
                <KeepWhole>
                  {"People counted in both lines. Someone who downgraded holds an approved I-140 in each, and " +
                    "USCIS counts every petition, so both counts run high by the same people."}
                </KeepWhole>
              </li>{" "}
              <li>People who leave the line. Nobody publishes how many, so nobody is taken out.</li>{" "}
              <li>
                Each count is worked out the same way as{" "}
                <IntentLink href="/tools/i485-queue-position#people-ahead" className="link">
                  the green card line
                </IntentLink>
                , which shows the method and where each part comes from.
              </li>
            </ul>
          </details>
        </>
      )}
    </div>
  );
}

/** Both lines as bars on one scale of priority dates, oldest on the left: the longer green, the further along. */
function TwoBars({ snapshot, country, priorityDate, today, className }: { snapshot: LineSnapshot; country: CountryKey; priorityDate: string | null; today: string; className?: string }) {
  const { latest } = snapshot;
  const charts = (["EB2", "EB3"] as const).map((line) => ({ line, final: latest?.finalAction[line]?.[country] ?? null, filing: latest?.datesForFiling[line]?.[country] ?? null }));
  const since = charts.flatMap(({ final, filing }) => [final, filing].flatMap((c) => (c?.kind === "date" ? [c.iso] : []))).sort()[0];
  const bars = charts.flatMap((c) => {
    const zones = cutoffZones(c.final, c.filing, priorityDate && priorityDate <= today ? priorityDate : null, today, since);
    return zones ? [{ ...c, zones }] : [];
  });
  if (bars.length === 0) return null;
  return (
    <div className={className}>
      <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0">
        {bars.map(({ line, final, filing, zones }) => (
          <div key={line}>
            <p className="mb-1 font-heading text-lg font-bold">{LINE_NAME[line]}</p>{" "}
            <CutoffBar zones={zones} label={`${LINE_NAME[line]}: approval cutoff ${cutoffLabel(final)}, filing cutoff ${cutoffLabel(filing)}`} />
          </div>
        ))}
      </div>{" "}
      <CutoffKey className="mt-4" />
    </div>
  );
}

/** Before a date is typed: this month's two cutoffs for the country picked, and which line's is later. */
function ThisMonth({ snapshot, country, today }: { snapshot: LineSnapshot; country: CountryKey; today: string }) {
  const latest = snapshot.latest;
  const of = (line: Pair) => latest?.finalAction[line]?.[country] ?? null;
  const [two, three] = [of("EB2"), of("EB3")];
  const day = (c: typeof two) => (c?.kind === "date" ? c.iso : c?.kind === "current" ? "9999" : null);
  const [a, b] = [day(two), day(three)];
  const head =
    a === null || b === null
      ? "This month's two cutoffs"
      : a === b
        ? `EB-2 and EB-3 stand at the same place for ${LINE_COUNTRY_LABEL[country]}`
        : `${a > b ? "EB-2" : "EB-3"} is further along for ${LINE_COUNTRY_LABEL[country]}`;
  return (
    <div>
      <div className="p-6 pb-0 sm:p-8 sm:pb-0">
        <p className="font-heading text-2xl font-bold leading-tight sm:text-3xl">
          <KeepWhole>{head}</KeepWhole>
        </p>{" "}
        <TwoBars snapshot={snapshot} country={country} priorityDate={null} today={today} className="mt-5" />{" "}
        <p className="mt-5 text-base">Type your priority date to see how many people stand ahead of you in each.</p>
      </div>{" "}
      <div className="mt-6 grid grid-cols-1 border-t-2 border-border sm:grid-cols-2 [&>*]:min-w-0">
        {(["EB2", "EB3"] as const).map((line) => (
          <div
            key={line}
            className={cn(
              "border-border p-6 sm:p-8 sm:[&:first-child]:border-r-2 max-sm:[&:first-child]:border-b-2",
              a !== null && b !== null && a !== b && (a > b) === (line === "EB2") && "bg-soft-good",
            )}
          >
            <p className="font-heading text-xl font-bold">{LINE_NAME[line]}</p>{" "}
            <p className="mt-2 font-heading text-3xl font-bold leading-tight tabular-nums">{cutoffLabel(of(line))}</p>{" "}
            <p className="mt-1 text-base text-soft">Final action{latest ? `, ${formatMonth(latest.bulletinMonth)}` : ""}</p>{" "}
            <p className="mt-3 text-base">
              <span className="text-soft">Dates for filing</span>{" "}
              <b className="font-bold tabular-nums">{cutoffLabel(latest?.datesForFiling[line]?.[country] ?? null)}</b>
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function Verdict({
  fewer,
  cmp,
  priorityDate,
  country,
}: {
  fewer: Fewer | null;
  cmp: ReturnType<typeof compareLines>;
  priorityDate: string;
  country: CountryKey;
}) {
  const date = formatAsOf(priorityDate);
  const where = LINE_COUNTRY_LABEL[country];
  let head: string;
  let body: string;
  if (fewer === null) {
    const reason = cmp.EB2.kind === "no-data" ? cmp.EB2.reason : cmp.EB3.kind === "no-data" ? cmp.EB3.reason : "";
    head = "Can't compare these two lines";
    body = reason;
  } else if (fewer === "both-current") {
    head = "Both lines are current for you";
    body = `A ${date} priority date is ahead of this month's final action date in EB-2 and EB-3 for ${where}.`;
  } else if (fewer === "overlap") {
    head = "Too close to call";
    body = `The two ranges overlap, so the counts can't say which line has fewer people ahead of ${date}.`;
  } else {
    const other: Pair = fewer === "EB2" ? "EB3" : "EB2";
    const mine = cmp[fewer];
    head =
      mine.kind === "current"
        ? `${LINE_NAME[fewer]} is current for you, and ${LINE_NAME[other]} isn't`
        : `${LINE_NAME[fewer]} has fewer people ahead of you`;
    const theirs = cmp[other];
    body =
      mine.kind === "estimate" && theirs.kind === "estimate"
        ? `For ${where} at ${date}: ${rangeLabel(mine)} in ${LINE_NAME[fewer]} against ${rangeLabel(theirs)} in ${LINE_NAME[other]}.`
        : `For ${where} at ${date}.`;
  }
  const good = fewer === "both-current" || ((fewer === "EB2" || fewer === "EB3") && cmp[fewer].kind === "current");
  return (
    <div className={cn("border-b-2 border-border p-6 sm:p-8", good && "bg-soft-good")}>
      <p className={EYEBROW_CLASS}>{LINE_COUNTRY_LABEL[country]}</p>{" "}
      <p className="mt-2 font-heading text-3xl font-bold leading-tight sm:text-4xl">{head}</p>{" "}
      {body ? <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">{body}</p> : null}
    </div>
  );
}

function rangeLabel(r: Extract<LineResult, { kind: "estimate" }>): string {
  const p = plausibleRange(r);
  return rangeText(p.low, p.high);
}

/**
 * The two ranges on one scale, so overlap is something you see rather than
 * something you're told. A disagreeing EB-2 check draws its raw range solid
 * and the scaled part as an outline: the answer is somewhere in the whole bar.
 */
function RangeRows({ cmp }: { cmp: ReturnType<typeof compareLines> }) {
  const rows = (["EB2", "EB3"] as const).map((line) => ({ line, r: cmp[line] }));
  const max = Math.max(
    1,
    ...rows.map(({ r }) => (r.kind === "estimate" ? plausibleRange(r).high : 0)),
  );
  if (!rows.some(({ r }) => r.kind === "estimate")) return null;
  const pct = (n: number) => `${(n / max) * 100}%`;
  return (
    <div className="border-b-2 border-border p-6 sm:p-8">
      <h3 className="font-heading text-lg font-bold">People ahead, on one scale</h3>{" "}
      <ChartTips label="People ahead in EB-2 and EB-3, on one scale" className="mt-4">
      <div className="space-y-4">
        {rows.map(({ line, r }) => (
          <div key={line} className="grid grid-cols-[3.5rem_1fr] items-center gap-3 [&>*]:min-w-0 sm:grid-cols-[4.5rem_1fr]">
            <span className="font-heading text-lg font-bold">{LINE_NAME[line]}</span>{" "}
            {r.kind === "estimate" ? (
              <div
                className="relative h-8 border-input bg-sage border"
                role="img"
                aria-label={`${LINE_NAME[line]}: ${rangeLabel(r)} people ahead`}
                data-tip={
                  r.check?.scaled
                    ? `${LINE_NAME[line]}\n${rangeLabel(r)} people ahead\nSolid: ${rangeText(r.peopleAhead.low, r.peopleAhead.high)}, the estimate\nScaled to USCIS's own count: ${rangeText(r.check.scaled.low, r.check.scaled.high)}`
                    : `${LINE_NAME[line]}\n${rangeLabel(r)} people ahead`
                }
              >
                {r.check?.scaled ? (
                  <span
                    className="absolute inset-y-0 border-dashed border-data-warn-ink border"
                    style={{ left: pct(plausibleRange(r).low), width: pct(plausibleRange(r).high - plausibleRange(r).low) }}
                    aria-hidden="true"
                  />
                ) : null}
                {/* People ahead are people waiting: the site's waiting yellow,
                    edged in its own stronger shade (round 3: no black marks). */}
                <span
                  className="absolute inset-y-0 border-2 border-data-warn bg-chart-yellow"
                  style={{ left: pct(r.peopleAhead.low), width: `max(4px, ${pct(r.peopleAhead.high - r.peopleAhead.low)})` }}
                  aria-hidden="true"
                />
              </div>
            ) : (
              <span className="text-base font-semibold text-soft">
                {r.kind === "current" ? "Current, nobody ahead in the line" : "Not available"}
              </span>
            )}
          </div>
        ))}
      </div>
      </ChartTips>{" "}
      <p className="mt-3 font-mono text-sm text-muted-foreground tabular-nums">0 to {roundPeople(max)} people</p>
    </div>
  );
}

function LineCard({
  line,
  result,
  snapshot,
  country,
  priorityDate,
  fewer,
}: {
  line: Pair;
  result: LineResult;
  snapshot: LineSnapshot;
  country: CountryKey;
  priorityDate: string;
  fewer: boolean;
}) {
  const headingId = `${useId()}-${line}`;
  const fa = snapshot.latest?.finalAction[line]?.[country] ?? null;
  const dff = snapshot.latest?.datesForFiling[line]?.[country] ?? null;
  const month = snapshot.latest?.bulletinMonth;
  const href = placeInLineHref({ category: line, country, priorityDate });
  return (
    <section
      className={cn(
        "border-border p-6 sm:p-8 md:[&:first-child]:border-r-2 max-md:[&:first-child]:border-b-2",
        fewer ? "bg-soft-good" : "",
      )}
      aria-labelledby={headingId}
    >
      <h3 id={headingId} className="font-heading text-2xl font-bold">
        {LINE_NAME[line]}
      </h3>{" "}
      <dl className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 text-base [&>*]:min-w-0 [&>dd]:whitespace-nowrap">
        <dt className="text-muted-foreground">Final action{month ? `, ${formatMonth(month)}` : ""}</dt>{" "}
        <dd className="font-bold tabular-nums">{cutoffLabel(fa)}</dd>{" "}
        <dt className="text-muted-foreground">Dates for filing</dt>{" "}
        <dd className="font-bold tabular-nums">{cutoffLabel(dff)}</dd>
      </dl>{" "}
      {result.kind === "current" ? (
        <p className="mt-5 font-heading text-3xl font-bold leading-tight">Current for you</p>
      ) : result.kind === "no-data" ? (
        <p className="mt-5 text-base text-soft">{result.reason}</p>
      ) : (
        <>
          <p className="mt-5 font-heading text-3xl font-bold leading-tight tabular-nums">
            {rangeLabel(result)}
          </p>{" "}
          <p className="font-heading text-lg font-bold">people ahead</p>{" "}
          {result.counted && result.counted.low > 0 ? (
            <p className="mt-2 text-base text-soft">
              USCIS counted at least{" "}
              <b className="font-bold text-foreground tabular-nums">{result.counted.low.toLocaleString("en-US")}</b><KeepWhole>{" of them in its I-485 inventory."}</KeepWhole>
            </p>
          ) : null}{" "}
          {result.check?.disagrees && result.check.scaled ? (
            <p className="mt-3 flex items-start gap-2 text-base leading-relaxed">
              <WarningIcon className="mt-1 h-4 w-4 shrink-0 text-data-warn-ink" weight="fill" aria-hidden="true" />{" "}
              <span>
                Wide for this line: counting every approved petition gives{" "}
                {rangeText(result.peopleAhead.low, result.peopleAhead.high)}, which runs{" "}
                {result.check.ratio.toFixed(1)} times USCIS&apos;s own count where both exist. One person can hold
                several petitions. Scaled down by that, it&apos;s{" "}
                {rangeText(result.check.scaled.low, result.check.scaled.high)}.
              </span>
            </p>
          ) : null}
        </>
      )}{" "}
      {result.kind === "estimate" && result.supply ? (
        <p className="mt-4 text-base text-soft">
          <b className="font-bold text-foreground tabular-nums">{result.supply.perYear.toLocaleString("en-US")}</b> green
          cards to this line and country in fiscal {result.supply.fy}, families included (State&apos;s Table V).
        </p>
      ) : null}{" "}
      {result.kind === "estimate" ? (
        <IntentLink
          href={href}
          className="link mt-4 inline-flex min-h-[44px] items-center gap-2 text-foreground"
        >
          Where they sit in {LINE_NAME[line]}
          <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
        </IntentLink>
      ) : null}
    </section>
  );
}
