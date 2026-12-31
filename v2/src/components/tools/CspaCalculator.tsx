"use client";

import { Fragment, useId, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { CheckCircleIcon, WarningIcon, XCircleIcon, HourglassMediumIcon } from "@phosphor-icons/react";

import { BirthDateInput } from "@/components/forms/BirthDateInput";
import { DateInput } from "@/components/forms/DateInput";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChoiceRow } from "@/components/ui/choice-row";
import { DateRuler } from "@/components/tools/DateRuler";
import { CspaAgeBar } from "@/components/tools/CspaAgeBar";
import { RequestFailed } from "@/components/tools/RequestFailed";
import { RuleNotes } from "@/components/tools/RuleNotes";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { formatInt } from "@/lib/format";
import { calculateCspa, CSPA_FINAL_ACTION_POLICY_FROM, parseCutoff, type ChartKind, type CountryKey } from "@/lib/perm";
import { ageWords, cspaDateWarnings, cspaVerdict, type CspaTone } from "@/lib/cspaWords";
import { bulletinsOf, type BulletinLine, type LineChartSet } from "@/lib/bulletinLineHistory";
import { cn } from "@/lib/utils";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { readerToday } from "@/lib/readerToday";
import { FIELD_BOX } from "@/lib/fieldBox";
import { longDayOf, shortDayOf } from "@convex/lib/months";

/** The Label component's look, for the rows that are a group rather than one field. */
const LABEL = "block text-sm font-semibold leading-none";
const ROUTES: readonly { value: LineChartSet; label: string }[] = [
  { value: "employment", label: "A job (employment-based)" },
  { value: "family", label: "Family" },
];
const FILING_CHARTS: readonly { value: ChartKind; label: string }[] = [
  { value: "finalAction", label: "Final Action Dates" },
  { value: "datesForFiling", label: "Dates for Filing" },
];

/**
 * Whether a child still counts as under 21 for a parent's green card, by the Child Status Protection Act.
 *
 * The reader gives the dates on their own papers (the child's birth, the petition's receipt and approval, the
 * priority date, and when the child filed, if they have); the line's history comes from the bulletin archive, one
 * line at a time. The answer is the CSPA age, the day the visa counted as available, and the deadline that matters
 * now. Every rule lives in `calculateCspa`; this file only asks for the dates and draws the answer.
 */

/** The child the picture shows before anyone types: the rules work out the age, on a bulletin that shows the date current. */
const EXAMPLE = { birth: "2005-05-20", filed: "2024-01-10", approved: "2025-01-15", month: "2026-10", today: "2026-10-15" };

const exampleChild = () =>
  calculateCspa({
    birthDate: EXAMPLE.birth,
    petitionFiled: EXAMPLE.filed,
    petitionApproved: EXAMPLE.approved,
    priorityDate: EXAMPLE.filed,
    category: "EB2",
    country: "india",
    bulletins: typedLine(EXAMPLE.month, EXAMPLE.approved, "EB2", "india", EXAMPLE.today),
    chart: "finalAction",
    today: EXAMPLE.today,
  });

/** The answer's block: on a phone it sits above the form, and a line under the form links back to it. */
const ANSWER_ID = "cspa-answer";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * In a frame on another site there is no bulletin line to read (/api/bulletin-line sits behind Cloudflare's browser
 * check, which a frame can't pass), so the reader types the month the visa became available. The same rules then read
 * a line current from that month through today's: never earlier than the approval, as the later of the two days counts.
 */
function typedLine(month: string, approved: string, category: string, country: CountryKey, today: string) {
  if (!MONTH_RE.test(month)) return [];
  let m = DATE_RE.test(approved) && approved.slice(0, 7) > month ? approved.slice(0, 7) : month;
  const months: string[] = [m];
  while (m < today.slice(0, 7)) {
    const [y, n] = m.split("-").map(Number) as [number, number];
    m = n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, "0")}`;
    months.push(m);
  }
  return months.map((bulletinMonth) => ({ bulletinMonth, finalAction: { [category]: { [country]: "C" } }, datesForFiling: {} }));
}


const COUNTRIES: { code: CountryKey; label: string }[] = [
  { code: "worldwide", label: "All other countries" },
  { code: "india", label: "India" },
  { code: "china", label: "China (mainland born)" },
  { code: "mexico", label: "Mexico" },
  { code: "philippines", label: "Philippines" },
];

const CATEGORY_LABELS: Record<string, string> = {
  EB1: "EB-1",
  EB2: "EB-2",
  EB3: "EB-3",
  EW3: "EB-3 other workers",
  EB4: "EB-4",
  CRW: "EB-4 religious workers",
  EB5: "EB-5 unreserved",
  EB5R: "EB-5 rural",
  EB5HU: "EB-5 high unemployment",
  EB5I: "EB-5 infrastructure",
  F1: "F1 (unmarried sons and daughters of citizens)",
  F2A: "F2A (spouses and children of residents)",
  F2B: "F2B (adult children of residents)",
  F3: "F3 (married sons and daughters of citizens)",
  F4: "F4 (brothers and sisters of citizens)",
};

const SELECT =
  `mt-1.5 block w-full ${FIELD_BOX}`;

const monthLong = (ym: string) =>
  new Date(`${ym}-15T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", timeZone: "UTC" });

const TONE: Record<CspaTone, { box: string; Icon: typeof CheckCircleIcon }> = {
  good: { box: "bg-soft-good", Icon: CheckCircleIcon },
  bad: { box: "bg-soft-bad", Icon: XCircleIcon },
  wait: { box: "bg-soft-wait", Icon: HourglassMediumIcon },
};

export function CspaCalculator({
  employmentCategories,
  familyCategories,
}: {
  employmentCategories: readonly string[];
  familyCategories: readonly string[];
}) {
  // Read in the browser: nothing below uses it until the reader has entered dates, so the server render never does.
  const today = useMemo(() => readerToday(), []);
  const framed = usePathname()?.startsWith("/embed/") ?? false;
  const [month, setMonth] = useState("");
  const ids = {
    month: useId(),
    birth: useId(),
    category: useId(),
    country: useId(),
    pd: useId(),
    filed: useId(),
    approved: useId(),
    sought: useId(),
  };
  const [birth, setBirth] = useState("");
  const [set, setSet] = useState<LineChartSet>("employment");
  const [category, setCategory] = useState(employmentCategories.includes("EB2") ? "EB2" : (employmentCategories[0] ?? ""));
  const [country, setCountry] = useState<CountryKey>("india");
  const [pd, setPd] = useState("");
  const [filed, setFiled] = useState("");
  const [approved, setApproved] = useState("");
  const [sought, setSought] = useState("");
  const [chart, setChart] = useState<ChartKind>("finalAction");

  const categories = set === "family" ? familyCategories : employmentCategories;
  const formerPolicyFiling = DATE_RE.test(sought) && sought < CSPA_FINAL_ACTION_POLICY_FROM;
  const usedChart: ChartKind = formerPolicyFiling && !framed ? chart : "finalAction";

  const ready = DATE_RE.test(birth) && DATE_RE.test(pd) && DATE_RE.test(filed) && category !== "";
  const line = usePublicQuery<{ ok: true; line: BulletinLine }>(
    ready && !framed ? `/api/bulletin-line?set=${set}&category=${encodeURIComponent(category)}&country=${country}` : "skip",
    { clearFor: "/api/bulletin-line" },
  );

  const outcome = useMemo(() => {
    if (!ready || (!framed && !line.data)) return null;
    try {
      const r = calculateCspa({
        birthDate: birth,
        petitionFiled: filed,
        ...(DATE_RE.test(approved) ? { petitionApproved: approved } : {}),
        priorityDate: pd,
        category,
        country,
        bulletins: framed ? typedLine(month, approved, category, country, today) : bulletinsOf(line.data!.line),
        ...(DATE_RE.test(sought) ? { soughtToAcquire: sought } : {}),
        chart: usedChart,
        today,
      });
      const warnings = cspaDateWarnings({ birth, filed, pd, sought: DATE_RE.test(sought) ? sought : null, today });
      if (framed && MONTH_RE.test(month) && month > today.slice(0, 7)) warnings.push("That month hasn't come yet. The answer below assumes the visa is available then.");
      // The notes about the bulletin archive don't apply to a month the reader typed.
      return { kind: "ok" as const, r: framed ? { ...r, caveats: [] } : r, warnings };
    } catch (e) {
      const message = e instanceof Error && /approved before/.test(e.message) ? "The approval date is before the receipt date. Check both." : "Enter each date as it appears on the notice.";
      return { kind: "error" as const, message };
    }
  }, [ready, framed, month, line.data, birth, filed, approved, pd, category, country, sought, usedChart, today]);

  const example = useMemo(() => exampleChild(), []);
  const r = outcome?.kind === "ok" ? outcome.r : null;
  // While a visa is available and the child is still under 21 on it, the day that matters is the last one to file.
  const fileBy = r?.status === "open" && r.counted?.underTwentyOne ? r.counted.seekBy : null;
  const qualifiesBy = r ? (r.lastQualifyingDay ?? r.lastQualifyingDayIfApprovedToday) : null;
  // The newest cutoff on the chart the answer reads, in words: how far the line has to go.
  const newest = useMemo(() => {
    const months = line.data?.line.months ?? [];
    const last = months[months.length - 1];
    if (!last) return null;
    const cutoff = parseCutoff((usedChart === "finalAction" ? last.finalAction : last.datesForFiling) ?? undefined);
    if (!cutoff) return null;
    const words = cutoff.kind === "current" ? "Current (C)" : cutoff.kind === "unavailable" ? "Unavailable (U)" : longDayOf(cutoff.iso);
    return { month: last.month, words };
  }, [line.data, usedChart]);
  const found = r ? cspaVerdict(r, pd, DATE_RE.test(sought) ? sought : null, " If the child did file, enter the date under When the child filed.") : null;
  // A frame hasn't read the chart, so it can't say the chart never reached the date.
  const v =
    found && framed && r?.status === "not-yet-available"
      ? { ...found, body: `Enter the month a visa became available once the Final Action chart shows a priority date of ${longDayOf(pd)} as current. A bulletin month starting on or before ${longDayOf(r.lastQualifyingDay!)} keeps the child under 21. Then the child has a year to file.` }
      : found;

  const problems = r && outcome?.kind === "ok" ? [...outcome.warnings, ...r.caveats] : [];

  return (
    // A child's dates and what they come to: click analytics skips all of it.
    <div className="ph-no-capture object p-5 sm:p-8" data-ph-no-capture>
      <div className="grid grid-cols-1 gap-x-8 gap-y-6 [&>*]:min-w-0 lg:grid-cols-2">
      <div id={ANSWER_ID} tabIndex={-1} data-answer className="lg:col-start-2 lg:row-start-1">
        {r && v ? (
          <>
            {problems.length > 0 ? (
              <ul className="mb-4 space-y-2">
                {problems.map((w) => (
                  <li key={w} className="flex items-start gap-2 bg-tint p-3 text-sm border-2 border-border">
                    <WarningIcon size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" /> {w}
                  </li>
                ))}
              </ul>
            ) : null}{" "}
            <div role="status" className={cn("flex items-start gap-3 border-2 border-border p-4 sm:p-5", TONE[v.tone].box)}>
              {(() => {
                const Icon = TONE[v.tone].Icon;
                return <Icon size={28} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" />;
              })()}{" "}
              <div className="min-w-0">
                <p className="font-heading text-xl font-bold leading-snug sm:text-2xl">{v.head}</p>{" "}
                <p className="mt-1.5 text-base leading-relaxed">{v.body}</p>
              </div>
            </div>{" "}
            {r.counted && r.pendingDays !== null ? (
              <div className="mt-4">
                <CspaAgeBar birth={birth} turns21={r.turns21} counted={r.counted} pendingDays={r.pendingDays} tone={v.tone} />
              </div>
            ) : null}{" "}
            <DateRuler
              className="mt-4"
              remind="Child's age (CSPA)"
              from={fileBy ? r.counted!.availableFrom : filed}
              to={fileBy ?? qualifiesBy}
              fromLabel={fileBy ? "Visa available" : "Petition filed"}
              toLabel={fileBy ? "File by" : "Under 21 if a visa is available by"}
              // Once a visa has counted as available the age is known, so only a year still open to file in is counted down.
              settled={r.counted !== null && fileBy === null && r.status !== "filed-waiting"}
              today={today}
              marks={[
                { at: r.turns21, label: "Turns 21", tone: "ink" as const },
                ...(DATE_RE.test(approved) ? [{ at: approved, label: "Approved", tone: "ink" as const }] : []),
                ...(r.counted && !fileBy ? [{ at: r.counted.availableFrom, label: "Visa available", tone: r.counted.underTwentyOne ? ("good" as const) : ("warn" as const) }] : []),
              ]}
              emptyHint="Enter the birth date, priority date and petition date"
            />
          </>
        ) : (
          <>
            <p className="text-base leading-relaxed text-soft">
              <KeepWhole>{`For example: born ${shortDayOf(EXAMPLE.birth)}, the parent's I-140 filed ${shortDayOf(EXAMPLE.filed)} and approved ${shortDayOf(EXAMPLE.approved)}, a visa from ${shortDayOf(example.counted!.availableFrom)}. Enter your dates and this becomes yours.`}</KeepWhole>
            </p>{" "}
            <p className={cn("mt-3 flex items-center gap-3 border-2 border-border p-4 font-heading text-2xl font-bold", TONE.good.box)}>
              <CheckCircleIcon size={28} weight="bold" className="shrink-0" aria-hidden="true" />{" "}
              <span>{example.counted!.underTwentyOne ? "Counts as under 21" : "21 or over"}</span>
            </p>{" "}
            <p className="mt-2 text-base leading-relaxed">{`This holds if the green card application is filed by ${shortDayOf(example.counted!.seekBy)}.`}</p>{" "}
            <div className="mt-4">
              <CspaAgeBar birth={EXAMPLE.birth} turns21={example.turns21} counted={example.counted!} pendingDays={example.pendingDays!} tone="good" />
            </div>
          </>
        )}
      </div>{" "}

      <div className="grid grid-cols-1 content-start gap-4 sm:grid-cols-2 lg:col-start-1 lg:row-start-1 [&>*]:min-w-0">
        <div>
          <Label htmlFor={ids.birth}>The child&apos;s date of birth</Label>{" "}
          <BirthDateInput id={ids.birth} value={birth} onChange={setBirth} today={today} className="mt-1.5" />
        </div>{" "}
        <ChoiceRow
          label="Green card through"
          labelClassName={LABEL}
          options={ROUTES}
          value={set}
          onChange={(next) => {
            setSet(next);
            const list = next === "family" ? familyCategories : employmentCategories;
            setCategory(list.includes("EB2") ? "EB2" : (list[0] ?? ""));
          }}
        />{" "}
        {framed ? null : (
          <>
            <div>
              <Label htmlFor={ids.category}>Category</Label>{" "}
              <select id={ids.category} value={category} onChange={(e) => setCategory(e.target.value)} className={SELECT}>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c] ?? c}
                  </option>
                ))}
              </select>
            </div>{" "}
            <div>
              <Label htmlFor={ids.country}>Country the line is charged to</Label>{" "}
              <select id={ids.country} value={country} onChange={(e) => setCountry(e.target.value as CountryKey)} className={SELECT}>
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}{" "}
        <div>
          <Label htmlFor={ids.pd}>Priority date</Label>{" "}
          <DateInput id={ids.pd} value={pd} onChange={(e) => setPd(e.target.value)} className="mt-1.5" />
        </div>{" "}
        <div>
          <Label htmlFor={ids.filed}>{keepWhole(set === "family" ? "I-130 receipt date" : "The parent's I-140 receipt date")}</Label>{" "}
          <DateInput id={ids.filed} value={filed} onChange={(e) => setFiled(e.target.value)} className="mt-1.5" />{" "}
          <p className="mt-1 text-sm text-muted-foreground">The petition the green card rests on.</p>
        </div>{" "}
        <div>
          <Label htmlFor={ids.approved}>Its approval date</Label>{" "}
          <DateInput id={ids.approved} value={approved} onChange={(e) => setApproved(e.target.value)} className="mt-1.5" />{" "}
          <p className="mt-1 text-sm text-muted-foreground">Leave empty while it&apos;s pending.</p>
        </div>{" "}
        <div>
          <Label htmlFor={ids.sought}>When the child filed (optional)</Label>{" "}
          <DateInput id={ids.sought} value={sought} onChange={(e) => setSought(e.target.value)} className="mt-1.5" />{" "}
          <p className="mt-1 text-sm text-muted-foreground"><KeepWhole>{"The I-485 receipt date, the DS-260, or the visa fee."}</KeepWhole></p>
        </div>{" "}
        {framed ? (
          <div>
            <Label htmlFor={ids.month}>Month a visa became available</Label>{" "}
            <Input id={ids.month} type="month" value={month} onChange={(e) => setMonth(e.target.value)} placeholder="YYYY-MM" className="mt-1.5 min-h-11 text-base" />{" "}
            <p className="mt-1 text-sm text-muted-foreground">The first visa bulletin month that showed the priority date current on Final Action Dates. {formerPolicyFiling ? "Filed before Aug 15, 2025: use the chart USCIS named that month." : "Leave empty if none has."}</p>
          </div>
        ) : null}{" "}
        {formerPolicyFiling && !framed ? (
          <div>
            <ChoiceRow
              label="Chart USCIS named for filing"
              labelClassName={LABEL}
              options={FILING_CHARTS}
              value={chart}
              onChange={setChart}
            />{" "}
            <p className="mt-1 text-sm text-muted-foreground">Filed before Aug 15, 2025: the chart USCIS named that month.</p>
          </div>
        ) : null}
        {r && v ? (
          // Not a second live region: the answer above is the one that's announced.
          <a href={`#${ANSWER_ID}`} className={cn("flex min-h-11 items-center gap-3 border-2 border-border p-3 text-base font-bold text-foreground underline sm:col-span-2 lg:hidden", TONE[v.tone].box)}>
            {(() => {
              const Icon = TONE[v.tone].Icon;
              return <Icon size={24} weight="bold" className="shrink-0" aria-hidden="true" />;
            })()}{" "}
            <span>{`${v.head}. See how`}</span>
          </a>
        ) : null}
      </div>{" "}
      </div>{" "}

      {line.failed ? (
        <RequestFailed className="mt-5 bg-tint p-4 border-2 border-border" what="The bulletin history for this line" failure={line.failure} onRetry={line.retry} />
      ) : null}{" "}
      {ready && !framed && !line.data && !line.failed ? (
        <p role="status" className="mt-5 text-sm text-muted-foreground">
          Reading every bulletin for this line…
        </p>
      ) : null}{" "}
      {outcome?.kind === "error" ? (
        <p className="mt-5 flex items-start gap-2 bg-tint p-3 text-sm border-2 border-border">
          <WarningIcon size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" /> {outcome.message}
        </p>
      ) : null}{" "}

      {r && v && outcome?.kind === "ok" ? (
        <div className="mt-5">
          {r.counted && r.pendingDays !== null ? null : (
          <dl className="grid grid-cols-1 border-y-2 border-border sm:grid-cols-3 [&>*]:min-w-0">
            <div className="border-b-2 border-border py-3 sm:border-b-0 sm:border-r-2 sm:pr-4">
              <dt className="text-sm text-muted-foreground">Turns 21</dt>{" "}
              <dd className="font-heading text-lg font-bold tabular-nums">{longDayOf(r.turns21)}</dd>
            </div>{" "}
            <div className="border-b-2 border-border py-3 sm:border-b-0 sm:border-r-2 sm:px-4">
              <dt className="text-sm text-muted-foreground">{r.pendingDays === null ? "Pending so far" : "Petition pending"}</dt>{" "}
              <dd className="font-heading text-lg font-bold tabular-nums">{formatInt((r.pendingDays ?? r.pendingSoFar)!)} days</dd>
            </div>{" "}
            <div className="py-3 sm:pl-4">
              {r.counted?.cspaAge ? (
                <>
                  <dt className="text-sm text-muted-foreground">CSPA age</dt>{" "}
                  <dd className="font-heading text-lg font-bold tabular-nums">{ageWords(r.counted.cspaAge)}</dd>
                </>
              ) : newest ? (
                <>
                  <dt className="text-sm text-muted-foreground">{usedChart === "finalAction" ? "Final Action" : "Dates for Filing"} cutoff, {monthLong(newest.month)}</dt>{" "}
                  <dd className="font-heading text-lg font-bold tabular-nums">{newest.words}</dd>
                </>
              ) : null}
            </div>
          </dl>
          )}{" "}

          {framed ? (
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">This takes the visa as still available since that month. The full calculator on PERM Tracker reads every bulletin and catches a date that moved back.</p>
          ) : null}{" "}
          {r.windows.length > 0 && !framed ? (
            <section className="mt-5" aria-label="When the visa was available">
              <h3 className="font-heading text-base font-bold">When the visa was available since the approval</h3>{" "}
              <ul className="mt-2 space-y-2">
                {r.windows.map((w) => (
                  <Fragment key={w.availableFrom}>
                    {" "}
                    <li
                      className={cn(
                        "grid grid-cols-1 gap-1 border-2 border-border p-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline sm:gap-x-4 [&>*]:min-w-0",
                        w === r.counted ? "bg-tint" : "",
                      )}
                    >
                      <span>
                        <span className="font-bold tabular-nums">{longDayOf(w.availableFrom)}</span> to{" "}
                        <span className="font-bold tabular-nums">{w.open ? `${monthLong(r.newestBulletin!)} and on` : longDayOf(w.through)}</span>
                        {w.fullYear ? ", a full year or more" : w.open ? ", still current" : ", under a year"}
                        {w === r.counted ? ". The one that counts." : "."}{" "}
                      </span>{" "}
                      <span className="tabular-nums text-muted-foreground">
                        {w.underTwentyOne === null ? "" : w.underTwentyOne ? `Under 21 (CSPA age ${w.cspaAge!.years})` : `21 or over (CSPA age ${w.cspaAge!.years})`}
                      </span>
                    </li>
                  </Fragment>
                ))}
              </ul>
            </section>
          ) : null}{" "}

          <div className="mt-4">
            <RuleNotes items={r.citations} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
