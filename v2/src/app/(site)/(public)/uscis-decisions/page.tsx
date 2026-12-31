/**
 * /uscis-decisions: every case our USCIS sample saw decided on a day (approved, denied, an evidence request sent,
 * withdrawn, closed), by form, service center and the days its receipt block's cases were received, a short page at a
 * time. The answer to "which USCIS cases were approved today?", from the numbers the sample reads on USCIS's own Case
 * Status page. Filters, the order and pages are links in the address (?day=, ?group=, ?form=, ?center=, ?month=,
 * ?sort=, ?dir=, ?page=), so the page works with no script and its first rows are in the HTML. Every filter and order
 * runs over the whole day's decisions on the server, before the page is cut (src/lib/uscisDecisions.ts).
 *
 * A receipt number shows as its block and four stars (src/lib/uscisDecisions.ts): the block's page has the rest. A
 * filtered address is kept out of search engines; the plain page stays found.
 */

import { PhonePart } from "@/components/ui/phone-part";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";
import { Suspense } from "react";
import { DownloadSimpleIcon } from "@phosphor-icons/react/ssr";

import { DataProvenance } from "@/components/data/DataProvenance";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { buttonVariants } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ServerPager } from "@/components/ui/server-pager";
import { DecisionsByDay } from "@/components/uscis/DecisionsByDay";
import { DecisionTable } from "@/components/uscis/DecisionTable";
import { DecisionsOverTime } from "@/components/uscis/DecisionsOverTime";
import { DecisionLetters } from "@/components/uscis/DecisionLetters";
import { MovesByDay } from "@/components/uscis/MovesByDay";
import { WeekAgainstLast, WeekLine } from "@/components/uscis/WeekAgainstLast";
import { WeekdayDecisions } from "@/components/uscis/WeekdayDecisions";
import { SilentUpdateLink } from "@/components/uscis/SilentUpdateLink";
import { EVERY_FORM, decisionsReach } from "@/lib/decisionsOverTime";
import { getDayDecisions, getDailyMoves, getDecisionDays, getDecisionForms, getDecisionLetters, getDecisionSpans, getFormDecisions, getTwoWeeks, getWeekdays } from "@/lib/db/uscisDecisions";
import { getSampleRfe } from "@/lib/db/uscisSample";
import { evidenceShares } from "@/lib/rfeSample";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { openGraphBase } from "@/lib/openGraphBase";
import { softFail } from "@/lib/softRead";
import { withSocialCard } from "@/lib/socialCard";
import {
  DECISION_GROUPS,
  DECISIONS_PATH,
  DECISIONS_PER,
  DECISIONS_CSV_MAX,
  decisionsCsvHref,
  decisionsFormFields,
  decisionsHref,
  goneDay,
  listedDays,
  openingDay,
  monthsNewestFirst,
  pickDecisions,
  quietDays,
  quietDaysSentence,
  readDecisionsAsk,
  type DecisionSort,
  type DecisionsAsk,
} from "@/lib/uscisDecisions";
import { settledThrough } from "@/lib/uscisMonthPace";
import { movesDays } from "@/lib/uscisMoves";
import { weekPair } from "@/lib/uscisWeeks";
import { weekdayBars } from "@/lib/uscisWeekdays";
import { CASE_STATUS_MARK } from "@/lib/statusTone";
import { SAMPLE_GROUP_TINT, SAMPLE_GROUP_WORD } from "@/lib/uscisSample";
import { MONTH_FORMS } from "@convex/lib/monthAlerts";
import { IOE_SYSTEM } from "@convex/lib/receiptWords";
import { easternDay } from "@convex/lib/time";

import { DECISIONS_FRAME, DecisionsHead, DecisionsSkeleton } from "./DecisionsShell";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CARD_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { FIELD_BOX } from "@/lib/fieldBox";

// Rendered per request: it reads its filters from the address. A day's rows are read once per half hour per server
// copy (src/lib/db/uscisDecisions.ts), so a visit costs no database read past the first.

// The searched phrase first ("uscis approvals"), then what the page holds; the H1 keeps the site map's name.
const TITLE = "USCIS Approvals and Denials by Day, by Form";
const DESCRIPTION =
  "Every case our sample saw USCIS approve, deny or send an evidence request on each day, by form, service center and the month its receipt was issued.";

type Search = Record<string, string | string[] | undefined>;

export async function generateMetadata({ searchParams }: { searchParams: Promise<Search> }): Promise<Metadata> {
  const filtered = Object.keys(await searchParams).length > 0;
  return withSocialCard(
    {
      title: TITLE,
      description: DESCRIPTION,
      alternates: { canonical: DECISIONS_PATH },
      openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: DECISIONS_PATH },
      ...(filtered ? { robots: { index: false, follow: true } } : {}),
    },
    "uscis-decisions",
  );
}

/** "Fri, Dec 4", from an ISO day, whatever the server's clock. */
function dayWords(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

const MONTH = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/** The headline groups, each a tile that picks it. */
const TILES = [
  { group: "approved", word: "Approved" },
  { group: "denied", word: "Denied" },
  { group: "rfe", word: "Evidence requests" },
] as const;

/** The rest of the decision groups, each a choice under the tiles. */
const OTHER_GROUPS = DECISION_GROUPS.filter((g) => !TILES.some((t) => t.group === g));

const CHOICE = "inline-flex min-h-11 items-center gap-2 border-2 px-3 text-base font-semibold";

function Choice({ href, picked, children }: { href: string; picked: boolean; children: React.ReactNode }) {
  return (
    <IntentLink href={href} aria-current={picked ? "true" : undefined} className={`${CHOICE} ${picked ? "border-foreground bg-primary text-primary-foreground" : "border-border bg-card hover:bg-tint"}`}>
      {children}
    </IntentLink>
  );
}

/** Everything that reads the day's decisions: streamed behind the page's own skeleton (DecisionsShell.tsx). */
async function DecisionsBody({ searchParams }: { searchParams: Promise<Search> }) {
  const q = await searchParams;
  const [read, overTime] = await Promise.all([
    getDecisionDays(),
    getFormDecisions(EVERY_FORM).catch(softFail("uscisDecisions.overTime", null)),
  ]);
  const finished = overTime?.days ? settledThrough(overTime.days) : null;
  const opens = openingDay(read, finished);
  const days = listedDays(read, opens);
  const ask = readDecisionsAsk(q, days, opens);
  const gone = goneDay(q, days);
  const [rows, spans, weekdays, weeks, countedForms, moves, rfe, letters] = await Promise.all([
    ask.day ? getDayDecisions(ask.day) : Promise.resolve([]),
    getDecisionSpans().catch(softFail("uscisDecisions.spans", {})),
    getWeekdays().catch(softFail("uscisDecisions.weekdays", null)),
    getTwoWeeks().catch(softFail("uscisDecisions.weeks", null)),
    getDecisionForms().catch(softFail("uscisDecisions.countedForms", [])),
    getDailyMoves().catch(softFail("uscisDecisions.moves", null)),
    getSampleRfe().catch(softFail("uscisDecisions.rfe", null)),
    getDecisionLetters().catch(softFail("uscisDecisions.letters", null)),
  ]);
  const got = pickDecisions(rows, ask, spans);
  const href = (change: Partial<DecisionsAsk>) => decisionsHref(ask, change, days, opens);
  const today = easternDay();
  // What each part a phone keeps closed says under its title; a part with nothing to draw isn't offered.
  const moveDays = movesDays(moves, ask.form);
  const pair = weekPair(weeks, ask.form);
  const busiestDay = (weekdayBars(weekdays, ask.form) ?? weekdayBars(weekdays, null))?.toSorted((a, b) => b.average - a.average)[0];
  const dayName = (d: string) => (d === today ? "Today so far" : dayWords(d));
  const quiet = quietDaysSentence(quietDays(days, today));
  const groupWord = ask.group === "all" ? "decided" : (SAMPLE_GROUP_WORD[ask.group] ?? ask.group).toLowerCase();
  const forms = Object.entries(got.counts.form).slice(0, 10);
  // Every form with a decision under the other filters, A to Z, for a form past the ten busiest (the chips).
  const allForms = Object.keys(got.counts.form).sort((a, b) => a.localeCompare(b, "en-US", { numeric: true }));
  const centers = Object.entries(got.counts.center);
  const months = Object.entries(got.counts.month).slice(0, 6);
  // Every month with a decision, for a receipt older than the six busiest (the chips): "filed near my date".
  const allMonths = monthsNewestFirst(got.counts.month);
  // The sample's decisions as a dataset (Search Console's Datasets report, Google's dataset search), dated by the
  // newest day listed.
  const dataset = days.length
    ? datasetSchemaFor(SITE_URL, ["uscis-sample"], {
        name: "USCIS decisions by day",
        description: DESCRIPTION,
        url: `${SITE_URL}${DECISIONS_PATH}`,
        dateModified: days[0],
        variableMeasured: ["USCIS decision", "USCIS form", "USCIS service center", "Receipt month"],
      })
    : null;

  return (
    <>
      {dataset ? <JsonLdScript schema={dataset} /> : null}
      {days.length === 0 ? (
        <>
        <p className="mt-8 max-w-2xl border-2 border-border bg-card p-5 text-base">
          The sample&apos;s decisions aren&apos;t in yet. Until then, see{" "}
          <IntentLink href="/uscis-receipt-blocks" className="link">
            where each receipt block stands
          </IntentLink>
          .
        </p>{" "}
        <StageClosingBox stage="uscis" source="uscis-decisions" className="mt-8 max-w-5xl" />
        </>
      ) : (
        <>
          {gone ? (
            <p role="status" className="mt-4 max-w-2xl border-2 border-border bg-soft-wait p-3 text-base">
              {`${dayWords(gone)} is older than the days listed here, so this shows ${dayName(ask.day)}.`}
            </p>
          ) : null}{" "}
          {/* The day's totals are the page's answer: how many USCIS approved, denied or asked about that day. */}
          <section aria-labelledby="day-totals" className="mt-8" data-answer="">
            {/* The figures carry their day in words, so the tiles read on their own. */}
            <h2 id="day-totals" className={CARD_TITLE}>
              {ask.day === today ? "Decisions today so far" : `Decisions on ${dayName(ask.day)}`}
            </h2>{" "}
            {/* A day is whole only once its cases have been looked at again, so a new day's low count reads as low. */}
            {finished && ask.day > finished ? (
              <p className="mt-2 max-w-2xl text-base">
                We&apos;re still counting this day, so its numbers will grow.{" "}
                {days.includes(finished) ? (
                  <IntentLink href={href({ day: finished })} className="link inline-flex min-h-11 items-center">
                    {`See ${dayName(finished)}, the last full day`}
                  </IntentLink>
                ) : null}
              </p>
            ) : finished && ask.day === opens && days[0]! > finished ? (
              // Opened days back with no reason given, the page reads as out of date.
              <p className="mt-2 max-w-2xl text-base">The newest workday that&apos;s fully counted. Later days are still filling in.</p>
            ) : null}{" "}
            <ul className="mt-3 grid max-w-3xl grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3 [&>*]:min-w-0">
              {TILES.map((t, i) => {
                const n = got.counts.group[t.group] ?? 0;
                const picked = ask.group === t.group;
                return (
                  <li key={t.group} className={i === 0 ? "col-span-2" : undefined}>
                  {" "}
                    <IntentLink
                      href={href({ group: t.group })}
                      aria-current={picked ? "true" : undefined}
                      className={`block h-full border-2 p-2.5 sm:p-4 ${picked ? "border-foreground bg-primary text-primary-foreground shadow-[4px_4px_0_0_var(--foreground)]" : "border-border bg-card hover:bg-tint"}`}
                    >
                      <span className="flex items-baseline gap-1.5 text-base font-semibold leading-tight sm:items-center sm:gap-2">
                        <span aria-hidden="true" className={`inline-block size-3 shrink-0 border border-foreground ${CASE_STATUS_MARK[SAMPLE_GROUP_TINT[t.group] ?? "flat"]}`} />
                        {t.word}
                      </span>{" "}
                      <span className={cn("mt-1 block font-mono font-bold tabular-nums", i === 0 ? "text-5xl sm:text-6xl" : "text-2xl sm:text-3xl")}>{formatInt(n)}</span>
                    </IntentLink>
                  </li>
                );
              })}
            </ul>{" "}
            <WeekLine doc={weeks} form={ask.form} />
          </section>{" "}
          {overTime?.days ? <DecisionsByDay days={overTime.days} picked={ask.day} hrefFor={(d) => (days.includes(d) ? href({ day: d }) : null)} /> : null}{" "}
          <form action={DECISIONS_PATH} method="get" className="mt-4 flex flex-wrap items-end gap-2">
            {decisionsFormFields(ask, days, "day").map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
            <label className="grid grid-cols-1 gap-1 text-sm font-semibold [&>*]:min-w-0">
              Another day{" "}
              <select name="day" defaultValue={ask.day} className={FIELD_BOX}>
                {days.map((d) => (
                  <option key={d} value={d}>
                    {finished && d > finished && d !== today ? `${dayName(d)}, so far` : dayName(d)}
                  </option>
                ))}
              </select>
            </label>{" "}
            <button type="submit" className={`${CHOICE} border-foreground bg-primary text-primary-foreground`}>
              Show that day
            </button>
          </form>{" "}
          {/* The day picker lists only days with a decision: a weekend or a holiday between them is said, never skipped. */}
          {quiet ? <p className="mt-3 max-w-2xl text-base text-soft">{quiet}</p> : null}{" "}
          {/* The reader's own case, right under the day's totals. */}
          <StageClosingBox stage="uscis" source="uscis-decisions" className="mt-8 max-w-5xl" />{" "}
          {overTime && decisionsReach(overTime) ? (
            <section id="any-time" aria-labelledby="any-time-title" className="mt-12 scroll-mt-24">
              <h2 id="any-time-title" className={SECTION_TITLE}>
                How many over any time
              </h2>{" "}
              <p className="mt-2 max-w-2xl text-base leading-relaxed">Pick a form and a time frame.</p>{" "}
              <div className="mt-4">
                <DecisionsOverTime standing={overTime} forms={countedForms} others={countedForms} evidence={evidenceShares(rfe)} />
              </div>
            </section>
          ) : null}{" "}
          <section aria-labelledby="list-title" className="mt-12">
            <h2 id="list-title" className={SECTION_TITLE}>
              {`${formatInt(got.total)} ${got.total === 1 ? "case" : "cases"} ${groupWord}, ${dayName(ask.day)}`}
            </h2>{" "}
            <PhonePart title="Narrow it down" line={`${ask.form ?? "Every form"}, ${ask.center ?? "everywhere"}, ${ask.month ? MONTH(ask.month) : "any month"}.`} shutOn="both" className="mt-4">
              <div className="[&>section>h2]:sr-only [&>section]:mt-4">
                <section aria-labelledby="filters-title" className="mt-8 space-y-5">
                  <h2 id="filters-title" className={CARD_TITLE}>
                    Narrow it down
                  </h2>{" "}
                  {/* Every decision group in the site's status code: the three above, then the rarer outcomes the day had. */}
                  <div>
                    <h3 className="text-base font-semibold">Decision</h3>{" "}
                    <ul className="mt-2 flex flex-wrap gap-2">
                      <li>
                        {" "}
                        <Choice href={href({ group: "all" })} picked={ask.group === "all"}>
                          {`Every decision (${formatInt(got.counts.all)})`}
                        </Choice>
                      </li>
                      {[...TILES.map((t) => t.group), ...OTHER_GROUPS].filter((g) => (got.counts.group[g] ?? 0) > 0 || ask.group === g).map((g) => (
                        <li key={g}>
                          {" "}
                          <Choice href={href({ group: g })} picked={ask.group === g}>
                            <span aria-hidden="true" className={`inline-block size-3 shrink-0 border border-foreground ${CASE_STATUS_MARK[SAMPLE_GROUP_TINT[g] ?? "flat"]}`} />
                            {`${SAMPLE_GROUP_WORD[g] ?? g} (${formatInt(got.counts.group[g] ?? 0)})`}
                          </Choice>
                        </li>
                      ))}
                    </ul>
                  </div>{" "}
                  <div>
                    <h3 className="text-base font-semibold">Form</h3>{" "}
                    <ul className="mt-2 flex flex-wrap gap-2">
                      <li>
                        {" "}
                        <Choice href={href({ form: null })} picked={!ask.form}>
                          Every form
                        </Choice>
                      </li>
                      {forms.map(([f, n]) => (
                        <li key={f}>
                        {" "}
                          <Choice href={href({ form: f })} picked={ask.form === f}>
                            <KeepWhole>{f}</KeepWhole> <span className="font-mono tabular-nums">{formatInt(n)}</span>
                          </Choice>
                        </li>
                      ))}
                    </ul>{" "}
                    {/* The chips show the ten busiest forms; every other form the day decided is one pick away. */}
                    {allForms.length > forms.length ? (
                      <form action={DECISIONS_PATH} method="get" className="mt-3 flex flex-wrap items-end gap-2">
                        {decisionsFormFields(ask, days, "form").map(([k, v]) => (
                          <input key={k} type="hidden" name={k} value={v} />
                        ))}
                        <label className="grid grid-cols-1 gap-1 text-sm font-semibold [&>*]:min-w-0">
                          All forms{" "}
                          <select name="form" defaultValue={ask.form ?? ""} className={FIELD_BOX}>
                            <option value="">Every form</option>
                            {allForms.map((f) => (
                              <option key={f} value={f}>
                                {`${f} (${formatInt(got.counts.form[f] ?? 0)})`}
                              </option>
                            ))}
                          </select>
                        </label>{" "}
                        <button type="submit" className={`${CHOICE} border-foreground bg-primary text-primary-foreground`}>
                          Show that form
                        </button>
                      </form>
                    ) : null}
                  </div>{" "}
                  <div>
                    <h3 className="text-base font-semibold">Where it was filed</h3>{" "}
                    <ul className="mt-2 flex flex-wrap gap-2">
                      <li>
                        {" "}
                        <Choice href={href({ center: null })} picked={!ask.center}>
                          Everywhere
                        </Choice>
                      </li>
                      {centers.map(([c, n]) => (
                        <li key={c}>
                        {" "}
                          <Choice href={href({ center: c })} picked={ask.center === c}>
                            <span className="font-mono">{c}</span> <span className="font-mono tabular-nums">{formatInt(n)}</span>
                          </Choice>
                        </li>
                      ))}
                    </ul>{" "}
                    <p className="mt-2 text-sm text-muted-foreground">IOE is {IOE_SYSTEM}. The other letters name a service center.</p>
                  </div>{" "}
                  {months.length > 0 ? (
                    <div>
                      <h3 className="text-base font-semibold">Month the receipt was issued</h3>{" "}
                      <ul className="mt-2 flex flex-wrap gap-2">
                        <li>
                          {" "}
                          <Choice href={href({ month: null })} picked={!ask.month}>
                            Any month
                          </Choice>
                        </li>
                        {months.map(([m, n]) => (
                          <li key={m}>
                        {" "}
                            <Choice href={href({ month: m })} picked={ask.month === m}>
                              {MONTH(m)} <span className="font-mono tabular-nums">{formatInt(n)}</span>
                            </Choice>
                          </li>
                        ))}
                      </ul>{" "}
                      {allMonths.length > months.length ? (
                        <form action={DECISIONS_PATH} method="get" className="mt-3 flex flex-wrap items-end gap-2">
                          {decisionsFormFields(ask, days).map(([k, v]) => (
                            <input key={k} type="hidden" name={k} value={v} />
                          ))}
                          <label className="grid grid-cols-1 gap-1 text-sm font-semibold [&>*]:min-w-0">
                            All months{" "}
                            <select
                              name="month"
                              defaultValue={ask.month ?? ""}
                              className={FIELD_BOX}
                            >
                              <option value="">Any month</option>
                              {allMonths.map((m) => (
                                <option key={m} value={m}>
                                  {`${MONTH(m)} (${formatInt(got.counts.month[m] ?? 0)})`}
                                </option>
                              ))}
                            </select>
                          </label>{" "}
                          <button type="submit" className={`${CHOICE} border-foreground bg-primary text-primary-foreground`}>
                            Show that month
                          </button>
                        </form>
                      ) : null}
                    </div>
                  ) : null}
                </section>
              </div>
            </PhonePart>{" "}
            {got.total === 0 ? (
              <p className="mt-3 text-base text-muted-foreground">Nothing matches these choices that day. Pick another form, center or day.</p>
            ) : (
              <>
                <DecisionTable
                  rows={got.rows}
                  label={`Cases ${groupWord} on ${dayName(ask.day)}, page ${got.page}`}
                  sort={{
                    by: ask.sort,
                    desc: ask.desc,
                    href: (key, desc) => href({ sort: key as DecisionSort, desc }),
                    label: "Order of the day's decisions",
                  }}
                />{" "}
                <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <a href={decisionsCsvHref(ask, days)} rel="nofollow" download className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}>
                    <DownloadSimpleIcon aria-hidden="true" weight="bold" className="size-4" /> Download CSV
                  </a>{" "}
                  {got.total > DECISIONS_CSV_MAX ? <span className="text-sm text-muted-foreground">{`The first ${formatInt(DECISIONS_CSV_MAX)} of ${formatInt(got.total)} rows, in this order.`}</span> : null}
                </p>{" "}
                <ServerPager
                  page={got.page}
                  pageCount={got.pages}
                  total={got.total}
                  per={ask.per}
                  perOptions={DECISIONS_PER}
                  href={(page, per) => href({ page, per })}
                  noun="cases"
                  label="Pages of the day's decisions"
                />
              </>
            )}
          </section>{" "}
          <SilentUpdateLink className="mt-8 max-w-3xl" />{" "}
          {moveDays ? (
            <PhonePart title="What USCIS did each day" line={`${formatInt(moveDays.reduce((n, d) => n + Object.values(d.counts).reduce((a, b) => a + b, 0), 0))} status changes over ${moveDays.length} days.`} row shutOn="both">
              <div className="[&>section>h2]:sr-only [&>section]:mt-4">
                <MovesByDay doc={moves} form={ask.form} className="mt-12" />
              </div>
            </PhonePart>
          ) : null}{" "}
          <PhonePart title="This month so far, form by form" line={`${MONTH_FORMS.length} forms, each with its own page.`} row shutOn="both">
            <div className="[&>section>h2]:sr-only [&>section]:mt-4">
              <section aria-labelledby="month-title" className="mt-12">
                <h2 id="month-title" className={SECTION_TITLE}>
                  This month so far, form by form
                </h2>{" "}
                <p className="mt-2 max-w-2xl text-base leading-relaxed">How many are approved, and which filing months they came from.</p>{" "}
                <ul className="mt-3 flex flex-wrap gap-2">
                  {MONTH_FORMS.map((f) => (
                    <li key={f}>
                      {" "}
                      <Choice href={`${DECISIONS_PATH}/${f.toLowerCase()}`} picked={false}>
                        <KeepWhole>{`${f} approvals`}</KeepWhole>
                      </Choice>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </PhonePart>{" "}
          <DecisionLetters doc={letters} rfe={rfe} form={ask.form} className="mt-12" />{" "}
          {pair ? (
            <PhonePart title="This week beside last" line={`${formatInt(pair.approved.now)} approved, ${formatInt(pair.approved.before)} the week before.`} row shutOn="both">
              <div className="[&>section>h2]:sr-only [&>section]:mt-4">
                <WeekAgainstLast doc={weeks} form={ask.form} className="mt-12" />
              </div>
            </PhonePart>
          ) : null}{" "}
          {busiestDay ? (
            <PhonePart title="Decisions by day of the week" line={`${busiestDay.name}: ${formatInt(busiestDay.average)} on an average day.`} row shutOn="both">
              <div className="[&>section>h2]:sr-only [&>section]:mt-4">
                <WeekdayDecisions doc={weekdays} form={ask.form} />
              </div>
            </PhonePart>
          ) : null}{" "}
          <PhonePart title="Where these come from" line="A large share of USCIS receipts, so not every case." row shutOn="both">
            <div className="[&>section>h2]:sr-only [&>section]:mt-4">
              <section aria-labelledby="how-title" className="mt-12 max-w-3xl">
                <h2 id="how-title" className={CARD_TITLE}>
                  Where these come from
                </h2>{" "}
                <p className="mt-2 text-base leading-relaxed">
                  We check a large share of USCIS receipts and list each case whose status changed to a decision. These are the cases we saw, not every case.
                </p>{" "}
                <p className="mt-2 text-base leading-relaxed">
                  A decision&apos;s day is the one USCIS&apos;s own notice gives, such
                  as &ldquo;On December 4, 2026, we approved&rdquo;, or the day we saw the change when the notice
                  gives none. The newest days keep growing as more decisions turn up. An oath ceremony notice prints no date, so
                  it counts on the last day USCIS was open before we saw it.
                </p>{" "}
                <p className="mt-2 text-base leading-relaxed">
                  A receipt number shows as its block: the block&apos;s page lists the numbers it checked
                  and where the rest stand.
                </p>{" "}
                <ul className="mt-3 space-y-1 text-base">
                  <li>
                    <IntentLink href="/uscis-receipt-blocks" className="link inline-flex min-h-11 items-center">
                      Where each receipt block stands
                    </IntentLink>
                  </li>{" "}
                  <li>
                    <IntentLink href="/uscis-case-status" className="link inline-flex min-h-11 items-center">
                      Check your own receipt
                    </IntentLink>
                  </li>
                </ul>
              </section>
            </div>
          </PhonePart>
        </>
      )}
    </>
  );
}

/**
 * The heading draws at once and the day's numbers stream in behind the page's own skeleton; loading.tsx draws the same
 * frame, heading and skeleton, so a tap on a link here shows this page's outline at once.
 */
export default function UscisDecisionsPage({ searchParams }: { searchParams: Promise<Search> }) {
  return (
    <div className={DECISIONS_FRAME}>
      <div className="pt-10 sm:pt-12" />
      <DecisionsHead />{" "}
      <Suspense fallback={<DecisionsSkeleton />}>
        <DecisionsBody searchParams={searchParams} />
      </Suspense>{" "}
      <DataProvenance datasets={["uscis-sample"]} className="mt-10" />
    </div>
  );
}
