/**
 * One visa bulletin line: a category for one chargeability, e.g. EB-2 India.
 *
 * The month pages answer "what does this bulletin say"; this answers the
 * question people type for their own row, "eb2 india visa bulletin": where
 * the cutoff stands on both charts, how it has moved a fiscal year at a time,
 * and what USCIS counts in the line behind it. Nothing on it is a forecast.
 *
 * The slug is `/visa-bulletin/categories/<category>-<country>`, a static
 * segment beside `[month]`, so the two can never answer the same URL.
 * Unknown slugs 404 from `generateMetadata`, before anything streams.
 */

import { PhonePart } from "@/components/ui/phone-part";
import { ConsularPauseNote } from "@/components/consular/ConsularPauseNote";
import { FamilyDateCheck } from "@/components/bulletin/FamilyDateCheck";
import { UscisChartNote } from "@/components/bulletin/UscisChartNote";
import { getUscisCharts } from "@/lib/uscisChartsFetch";
import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { notFound } from "next/navigation";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { DataProvenance } from "@/components/data/DataProvenance";
import { lineIssuance, monthName } from "@/lib/db/visaIssuances";
import { BulletinAlertForm } from "@/components/tools/BulletinAlertForm";
import { bulletinSearchHref } from "@/lib/bulletinSearch";
import { BulletinPushAlert } from "@/components/tools/BulletinPushAlert";
import { BulletinTelegramAlert } from "@/components/tools/TelegramAlert";
import { PackedPriorityDateEstimator } from "@/components/tools/PackedBulletins";
import { packBulletins } from "@/lib/packBulletins";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { isAlertCategory, isFamilyLine } from "@convex/lib/bulletinLineNames";
import { bulletinMonthLabel, cutoffGap, gapLabel } from "@/lib/bulletinNext";
import { cutoffLabel } from "@convex/lib/perm/calculators/priorityDate";
import {
  FAMILY_WHO,
  LINE_CATEGORY_SHORT,
  LINE_COUNTRY_SHORT,
  LINE_PAGE_COUNTRIES,
  fiscalYearMoves,
  lineSlug,
  lineSlugs,
  parseLineSlug,
} from "@/lib/bulletinLines";
import { breadcrumbSchema } from "@/lib/breadcrumbs";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import type { BulletinMonth, CountryKey, Cutoff } from "@/lib/perm";
import { getFamilyLineCounts, getLineCounts } from "@/lib/db/bulletinLine";
import { getI140Places } from "@/lib/db/uscisRecords";
import { I140_PREFERENCES } from "@/lib/uscisRecords";
import { LineI140 } from "@/components/uscis/I140Places";
import { categoriesIn, getFamilyLinePace, summariseBulletins, type BoardCell } from "@/lib/db/bulletin";
import { getFamilyBulletinSeries, getVisaBulletins } from "@/lib/db/publicData";
import { DAYS_PER_MONTH, easternDay } from "@/lib/time";
import { BUTTON_WRAPS, buttonVariants } from "@/components/ui/button";
import { FoldedFigures } from "@/components/ui/phone-table";
import { PagedTable } from "@/components/ui/paged-table";
import { softFail } from "@/lib/softRead";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { pdHref } from "@/lib/priorityDateCohorts";
import { placeInLineHref } from "@/lib/placeInLine";
import { cn } from "@/lib/utils";
import { CARD_TITLE, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { longDate } from "@convex/lib/months";
import { PagePicture } from "@/components/ui/page-picture";
import { GuidesFor } from "@/components/content/GuidesFor";

// A bulletin changes once a month and USCIS's counts monthly or quarterly.
export const revalidate = 86400;

const YEAR_HEAD = "px-4 py-3 font-bold max-sm:px-2";
/** A cutoff orders by its date; "current" and "unavailable" have none, so they sit last. */
const cutoffKey = (c: Cutoff) => (c.kind === "date" ? c.iso : null);
export const dynamicParams = true;

/** Lines the green card line calculator covers. */
const GREEN_CARD_LINE = new Set(["EB2", "EB3", "EW3"]);

// A failed read throws: caught as an empty archive, it made every line "not
// found", and a refresh during a database blip would store that 404 for a day.
// Thrown, the refresh fails and the last good page stays.
async function loadArchive(set: "employment" | "family"): Promise<BulletinMonth[]> {
  if (set === "family") return getFamilyBulletinSeries();
  const raw = await getVisaBulletins();
  return raw
    .map((b) => ({
      bulletinMonth: b.bulletinMonth,
      finalAction: (b.finalAction ?? {}) as BulletinMonth["finalAction"],
      datesForFiling: (b.datesForFiling ?? {}) as BulletinMonth["datesForFiling"],
    }))
    .sort((a, z) => a.bulletinMonth.localeCompare(z.bulletinMonth));
}

async function load(slug: string) {
  const line = parseLineSlug(slug);
  if (!line) return null;
  const bulletins = await loadArchive(isFamilyLine(line.category) ? "family" : "employment");
  const board = summariseBulletins(bulletins);
  if (!board) return null;
  const pick = (cells: BoardCell[]) => cells.find((c) => c.category === line.category && c.country === line.country) ?? null;
  const fa = pick(board.finalAction);
  if (!fa) return null;
  return { ...line, bulletins, board, fa, dff: pick(board.datesForFiling) };
}

function names(category: string, country: CountryKey) {
  return { cat: LINE_CATEGORY_SHORT[category] ?? category, where: LINE_COUNTRY_SHORT[country] };
}

export async function generateStaticParams() {
  // At build, an unreadable archive prerenders nothing; each line renders on its first request.
  const sets = await Promise.all(
    (["employment", "family"] as const).map((set) => loadArchive(set).catch(softFail("visa-bulletin/categories/[line]/page.loadArchive", []))),
  );
  return lineSlugs(sets.flatMap(categoriesIn)).map((line) => ({ line }));
}

export async function generateMetadata({ params }: { params: Promise<{ line: string }> }): Promise<Metadata> {
  const { line } = await params;
  const got = await load(line);
  if (!got) notFound();
  const { cat, where } = names(got.category, got.country);
  // "Cutoff" is what people check; "history" is what the page adds. A long line name drops "and History" first,
  // then "Cutoff", so the title fits what Google shows (60 characters) and the line's own words are never cut.
  const base = [`${cat} ${where} Visa Bulletin Cutoff and History`, `${cat} ${where} Visa Bulletin Cutoff`, `${cat} ${where} Visa Bulletin`]
    .find((t) => t.length <= 60) ?? `${cat} ${where} Visa Bulletin`;
  const description = `The ${cat} cutoff for ${where === "Rest of World" ? "the rest of the world" : where}: this month on both charts, each fiscal year since ${got.board.firstMonth.slice(0, 4)}, and USCIS's count behind it.`;
  const path = `/visa-bulletin/categories/${line}`;
  return withSocialCard(
    {
      // The brand suffix is 15 characters; a long line name keeps its words instead.
      title: base.length + 15 > 60 ? { absolute: base } : base,
      description,
      alternates: { canonical: path },
      openGraph: { ...openGraphBase, title: `${base} | PERM Tracker`, description, url: path },
    },
    "visa-bulletin-categories",
  );
}

function movedLabel(days: number | null): string {
  if (days === null) return "not dated";
  if (days === 0) return "no change";
  return days > 0 ? `+${days.toLocaleString("en-US")} days` : `${days.toLocaleString("en-US")} days`;
}

function paceSentence(cell: BoardCell): string {
  if (cell.latest.kind === "unavailable") return "The line is shut this month, so no pace is given for it.";
  if (cell.movedDays === null || cell.spanMonths === null || cell.spanMonths <= 0) {
    return cell.latest.kind === "current"
      ? "Current in the newest bulletin, so there's no dated run to measure."
      : "Too few dated bulletins to measure a pace.";
  }
  const months = Math.round(cell.movedDays / DAYS_PER_MONTH);
  return `It moved ${months} month${months === 1 ? "" : "s"} of priority dates across ${cell.spanMonths} months of bulletins.`;
}

export default async function BulletinLinePage({ params }: { params: Promise<{ line: string }> }) {
  const { line: slug } = await params;
  const got = await load(slug);
  if (!got) notFound();
  const { category, country, bulletins, board, fa, dff } = got;
  const { cat, where } = names(category, country);
  const family = isFamilyLine(category);
  const who = FAMILY_WHO[category];
  const i140Born = !family && country !== "worldwide" && I140_PREFERENCES.some((p) => p.id === category.toLowerCase()) ? LINE_COUNTRY_SHORT[country].toUpperCase() : null;
  const [counts, issued, uscisCharts, pace, i140] = await Promise.all([
    family ? getFamilyLineCounts(category, country) : getLineCounts(category, country),
    lineIssuance(category, country).catch(softFail("visa-bulletin/categories/[line]/page.lineIssuance", null)),
    getUscisCharts(),
    family ? getFamilyLinePace().catch(softFail("visa-bulletin/categories/[line]/page.pace", null)) : null,
    i140Born ? getI140Places(i140Born).catch(softFail("visa-bulletin/categories/[line]/page.i140", [])) : Promise.resolve([]),
  ]);
  const newest = bulletins[bulletins.length - 1]!;
  const years = fiscalYearMoves(fa.states);
  // How far the final action cutoff sits behind this bulletin's own month.
  const gap = cutoffGap(fa.latestMonth, fa.latest);
  // One scale for every year's bar, so a year that moved four times as far
  // draws four times as long.
  const maxMove = Math.max(1, ...years.map((y) => Math.abs(y.movedDays ?? 0)));
  const path = `/visa-bulletin/categories/${slug}`;

  const breadcrumb = breadcrumbSchema(path, `${cat} ${where}`);

  const sameCategory = LINE_PAGE_COUNTRIES.filter((c) => c !== country);
  const sameCountry = board.categories.filter((c) => c !== category && LINE_CATEGORY_SHORT[c]);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={breadcrumb} />

      <header>
        <PagePicture name="queue" />{" "}
        <h1 className={PAGE_TITLE}>
          <span translate="no">{cat}</span>, {where}
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          {who ? `For ${who}. ` : null}Where this line&apos;s cutoff stands, how it has moved a fiscal year at a time, and what USCIS counts behind
          it. From the State Department&apos;s bulletins, {bulletinMonthLabel(board.firstMonth)} to{" "}
          {bulletinMonthLabel(board.lastMonth)}.
        </p>
      </header>

      <section className="mt-10" aria-labelledby="now">
        <h2 id="now" className="sr-only">
          This month
        </h2>
        <dl data-answer className="border-t-2 border-border">
          <div className="grid grid-cols-1 gap-y-1 border-b-2 border-border py-3 sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-x-4">
            <dt className="text-base text-soft">Final action, {bulletinMonthLabel(fa.latestMonth)}</dt>{" "}
            <dd className="font-heading text-2xl font-bold tabular-nums">{cutoffLabel(fa.latest)}</dd>
          </div>{" "}
          <div className="grid grid-cols-1 gap-y-1 border-b-2 border-border py-3 sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-x-4">
            <dt className="text-base text-soft">
              Dates for filing{dff ? `, ${bulletinMonthLabel(dff.latestMonth)}` : ""}
            </dt>{" "}
            <dd className="font-heading text-2xl font-bold tabular-nums">{cutoffLabel(dff?.latest ?? null)}</dd>
          </div>{" "}
          {gap ? (
            <div className="grid grid-cols-1 gap-y-1 border-b-2 border-border py-3 sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-x-4">
              <dt className="text-base text-soft">Behind the bulletin</dt>{" "}
              <dd>
                <span className="font-heading text-2xl font-bold tabular-nums">{gapLabel(gap)}</span>{" "}
                <span className="block text-sm text-muted-foreground">
                  {`The ${bulletinMonthLabel(fa.latestMonth)} bulletin approves priority dates from before ${cutoffLabel(fa.latest)}.`}
                </span>{" "}
                {gap.years > 0 ? (
                  // One square a year between the cutoff and the bulletin's month.
                  <span className="mt-2 flex flex-wrap gap-1" aria-hidden="true">
                    {Array.from({ length: gap.years }, (_, i) => (
                      <span key={i} className="size-4 border border-data-warn-ink bg-chart-yellow" />
                    ))}
                  </span>
                ) : null}
              </dd>
            </div>
          ) : null}{" "}
          <div className="grid grid-cols-1 gap-y-1 border-b-2 border-border py-3 sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-x-4">
            <dt className="text-base text-soft">Since October 2014</dt>{" "}
            <dd className="text-base leading-relaxed">
              {paceSentence(fa)}{" "}
              {fa.retrogressions.length > 0
                ? `It went backwards or shut ${fa.retrogressions.length} time${fa.retrogressions.length === 1 ? "" : "s"}, most recently in ${bulletinMonthLabel(fa.retrogressions[fa.retrogressions.length - 1]!)}.`
                : "It never went backwards."}
            </dd>
          </div>
        </dl>{" "}
        <p className="mt-3 text-base text-muted-foreground">
          <KeepWhole>
            {"Final action decides when a green card can be approved. Dates for filing, when USCIS allows it, " +
              "decides when an I-485 can be filed."}
          </KeepWhole>{" "}
          <Link href="/guides/how-the-visa-bulletin-works" className="link">
            How the visa bulletin works
          </Link>
          .
        </p>{" "}
        <p className="mt-1">
          <IntentLink href={bulletinSearchHref(category, country, family ? "family" : "employment")} className="link inline-flex min-h-11 items-center font-bold">
            Every month of this line, in the case search
          </IntentLink>
        </p>
      </section>{" "}
      {/* The next step for this line, right under where it stands. */}
      <section id="bulletin-alert" className="mt-8 max-w-3xl scroll-mt-24">
        <BulletinAlertForm
          source={`visa-bulletin/categories/${slug}`}
          initialCategory={isAlertCategory(category) ? category : undefined}
          initialCountry={country}
        />{" "}
        {/* The same news as a browser notification, for this line only (convex/bulletinPushAlerts.ts). */}
        <BulletinPushAlert category={category} country={country} className="mt-4" />{" "}
        {/* And as a Telegram message, once that channel is on (convex/telegramAlerts.ts). */}
        <BulletinTelegramAlert category={category} country={country} />
      </section>{" "}
      {/* The step after the line (N27 B.3): once a date is current, the I-485 inside the U.S. or the consulate abroad. */}
      <section aria-labelledby="once-current" className="mt-8 border-l-4 border-primary bg-tint px-4 py-4 sm:px-5">
        <h2 id="once-current" className={CARD_TITLE}>
          {fa.latest.kind === "current" ? "This line is current: the next step" : "Once your date is current: the next step"}
        </h2>{" "}
        <ul className="mt-2 flex flex-col gap-x-6 sm:flex-row sm:flex-wrap">
          <li>
            <IntentLink href="/uscis-processing-times/i-485" className="link inline-flex min-h-[44px] items-center font-bold">
              <KeepWhole>{"The I-485 and how long it takes"}</KeepWhole>
            </IntentLink>{" "}
          </li>{" "}
          <li>
            <IntentLink href="/i485-by-field-office" className="link inline-flex min-h-[44px] items-center font-bold">
              <KeepWhole>{"The I-485 at your field office"}</KeepWhole>
            </IntentLink>{" "}
          </li>{" "}
          <li>
            <IntentLink href="/consular-posts" className="link inline-flex min-h-[44px] items-center font-bold">
              Outside the U.S.: your consulate
            </IntentLink>{" "}
          </li>{" "}
          <li>
            {family ? (
              <IntentLink href="/visa-bulletin/family" className="link inline-flex min-h-[44px] items-center font-bold">
                Every family cutoff, side by side
              </IntentLink>
            ) : (
              <IntentLink href={pdHref(category, country)} className="link inline-flex min-h-[44px] items-center font-bold">
                How far people with your date have got
              </IntentLink>
            )}{" "}
          </li>
        </ul>
      </section>{" "}
      <UscisChartNote charts={uscisCharts} month={fa.latestMonth} only={family ? "family" : "employment"} className="mt-8" />
      <ConsularPauseNote className="mt-6" />{" "}

      {family ? (
        <FamilyDateCheck
          newest={{ bulletinMonth: newest.bulletinMonth, finalAction: newest.finalAction, datesForFiling: newest.datesForFiling }}
          categories={board.categories.map((code) => ({ code, label: LINE_CATEGORY_SHORT[code] ?? code, who: FAMILY_WHO[code] ?? "" }))}
          today={easternDay()}
          uscisMonth={uscisCharts?.month ?? null}
          uscisChart={uscisCharts?.family ?? null}
          pace={pace}
          initialCategory={category}
          initialCountry={country}
          className="mt-12"
        />
      ) : (
        <section className="mt-12">
          <h2 className={SECTION_TITLE}>Check your priority date</h2>{" "}
          <PackedPriorityDateEstimator
            packed={packBulletins(bulletins)}
            categoryCodes={board.categories}
            today={easternDay()}
            initialCategory={category}
            initialCountry={country}
            className="mt-4"
          />
        </section>
      )}

      <PhonePart title="A fiscal year at a time" className="max-sm:mt-3">
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
          <section className="mt-12" aria-labelledby="by-year">
            <h2 id="by-year" className={SECTION_TITLE}>
              A fiscal year at a time
            </h2>{" "}
            <p className="mt-2 max-w-3xl text-base text-muted-foreground">
              The final action cutoff in each year&apos;s first bulletin (October) against its last (September), the year the
              State Department plans visa numbers for. Newest first.
            </p>{" "}
            {/* A phone's "More" button sits at the box's top, so the table starts under it and no heading is covered. */}
            <PagedTable
              label="Cutoffs a fiscal year at a time"
              className="mt-4"
              boxClassName="max-sm:pt-14"
              tableClassName="w-full sm:min-w-[560px] border-t-2 border-[var(--object-border)] text-left text-base"
              headClassName="border-b-2 border-border bg-sage"
              noun="fiscal years"
              columns={[
                { label: "Fiscal year", className: YEAR_HEAD, keys: years.map((y) => y.fy), descending: true },
                { label: "Moved", className: YEAR_HEAD, keys: years.map((y) => y.movedDays), descending: true },
                { label: "First bulletin", className: YEAR_HEAD, keys: years.map((y) => cutoffKey(y.start.cutoff)), date: true, descending: true, fold: true },
                { label: "Last bulletin", className: YEAR_HEAD, keys: years.map((y) => cutoffKey(y.end.cutoff)), date: true, descending: true },
                { label: "Steps back", className: YEAR_HEAD, keys: years.map((y) => y.backwards), descending: true, fold: true },
              ]}
              rows={years.map((y) => (
                    <tr translate="no" key={y.fy} className="border-b border-border last:border-b-0">
                      <th scope="row" className="px-4 py-3 font-bold tabular-nums max-sm:px-2 max-sm:align-top">
                        FY{y.fy}
                        {y.partial ? <span className="font-normal text-muted-foreground"> (part)</span> : null}{" "}
                        <FoldedFigures
                          wrap
                          className="font-normal"
                          items={[
                            { key: "first", label: "First bulletin", value: cutoffLabel(y.start.cutoff) },
                            { key: "back", label: "Steps back", value: y.backwards },
                          ]}
                        />
                      </th>
                      <td className="px-4 py-3 tabular-nums max-sm:px-2 max-sm:align-top">
                        {/* The year's move, drawn from an ink centre line: forward
                            to the right in green, backwards to the left in red. */}
                        <span className="flex items-center gap-3">
                          <span aria-hidden="true" className="relative hidden h-3 w-40 shrink-0 bg-sage sm:block">
                            <span className="absolute inset-y-[-3px] left-1/2 w-0.5 -translate-x-1/2 bg-foreground" />
                            {y.movedDays ? (
                              <span
                                className={`absolute inset-y-0 ${y.movedDays > 0 ? "left-1/2 bg-chart-green" : "right-1/2 bg-chart-red"}`}
                                style={{ width: `${Math.max(2, (Math.abs(y.movedDays) / maxMove) * 50)}%` }}
                              />
                            ) : null}
                          </span>{" "}
                          <span>{movedLabel(y.movedDays)}</span>
                        </span>{" "}
                      </td>
                      <td className="px-4 py-3 tabular-nums max-sm:hidden">{cutoffLabel(y.start.cutoff)}{" "}</td>
                      <td className="px-4 py-3 tabular-nums max-sm:px-2 max-sm:align-top">{cutoffLabel(y.end.cutoff)}{" "}</td>
                      <td className="px-4 py-3 tabular-nums max-sm:hidden">{y.backwards}{" "}</td>
                    </tr>
                  ))}
            />
          </section>
        </div>
      </PhonePart>

      {counts.awaiting || counts.inventory ? (
        <PhonePart title="What USCIS counts in this line" className="max-sm:mt-3">
          <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
            <section className="mt-12" aria-labelledby="counts">
              <h2 id="counts" className={SECTION_TITLE}>
                What USCIS counts in this line
              </h2>{" "}
              <dl className="mt-4 grid grid-cols-1 gap-4 [&>*]:min-w-0 sm:grid-cols-3">
                {counts.awaiting ? (
                  <div className="bg-sage p-4 border-2 shadow-hard border-border">
                    <dt className="text-base text-soft">Approved petitions waiting for a visa number</dt>{" "}
                    <dd className="mt-1 font-heading text-3xl font-bold tabular-nums">
                      {counts.awaiting.count.toLocaleString("en-US")}
                    </dd>{" "}
                    <dd className="tabular-nums text-sm text-muted-foreground">as of {bulletinMonthLabel(counts.awaiting.asOf)}, primary applicants</dd>
                  </div>
                ) : null}
                {counts.inventory ? (
                  <Fragment>
                    {" "}
                    <div className="bg-sage p-4 border-2 shadow-hard border-border">
                      <dt className="text-base text-soft"><KeepWhole>{"I-485s pending, visa number available"}</KeepWhole></dt>{" "}
                      <dd className="mt-1 font-heading text-3xl font-bold tabular-nums">
                        {rangeLabel(counts.inventory.available)}
                      </dd>{" "}
                      <dd className="text-sm text-muted-foreground">inventory of {longDate(counts.inventory.asOf) ?? counts.inventory.asOf}</dd>
                    </div>{" "}
                    <div className="bg-sage p-4 border-2 shadow-hard border-border">
                      <dt className="text-base text-soft"><KeepWhole>{"I-485s pending, waiting for a visa number"}</KeepWhole></dt>{" "}
                      <dd className="mt-1 font-heading text-3xl font-bold tabular-nums">
                        {rangeLabel(counts.inventory.awaiting)}
                      </dd>{" "}
                      <dd className="text-sm text-muted-foreground">inventory of {longDate(counts.inventory.asOf) ?? counts.inventory.asOf}</dd>
                    </div>
                  </Fragment>
                ) : null}
              </dl>{" "}
              <p className="mt-4 max-w-3xl text-base text-muted-foreground">
                <KeepWhole>
                  {family
                    ? "It counts approved I-130s. Each one can bring a husband or wife and children, so more people are waiting than this. USCIS publishes no count by priority date for family lines."
                    : "Approved counts count petitions. They don't count people. I-485 counts are ranges (USCIS " +
                      "withholds cells of 1 to 10) and leave out people getting their visa abroad."}
                </KeepWhole>
              </p>{" "}
              {i140Born ? <LineI140 rows={i140} preference={category.toLowerCase()} place={i140Born} where={where} /> : null}{" "}
              {GREEN_CARD_LINE.has(category) ? (
                <Link
                  href={placeInLineHref({ category, country })}
                  // Wraps on a phone: on one line it ran 85px past a 320px screen (the phone sweep, Nov 29 2026).
                  className={cn(buttonVariants({ variant: "outline", size: "lg" }), BUTTON_WRAPS, "mt-4")}
                >
                  Count everyone ahead of your date in this line
                  <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : null}
            </section>
          </div>
        </PhonePart>
      ) : null}

      {issued ? (
        <PhonePart title="What State issued abroad in this line" className="max-sm:mt-3">
          <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
            <section className="mt-12 border-2 shadow-hard p-6 sm:p-8 bg-card border-border" aria-labelledby="issued">
              <h2 id="issued" className={CARD_TITLE}>
                What State issued abroad in this line
              </h2>{" "}
              <p className="mt-2 max-w-3xl text-base leading-relaxed">
                <span className="font-heading text-3xl font-bold tabular-nums">{issued.total.toLocaleString("en-US")}</span>{" "}
                {keepWhole(issued.wholeCategory ? "EB-5 visas (all EB-5, which State doesn't split by set-aside)" : `${cat} visas`)}{" "}
                {country === "worldwide" ? "to people outside the four countries listed apart" : `to people chargeable to ${where}`}{" "}
                from {monthName(issued.from)} to {monthName(issued.to)}, {issued.newest.toLocaleString("en-US")} of them in{" "}
                {monthName(issued.to)}. Consulates only: a green card granted inside the US isn&apos;t in this count.{" "}
                <Link href="/visa-issuances" className="link">
                  Every month and category
                </Link>
                .
              </p>
            </section>
          </div>
        </PhonePart>
      ) : null}

      <nav className="mt-12" aria-labelledby="other-lines">
        <h2 id="other-lines" className={SECTION_TITLE}>
          Other lines
        </h2>{" "}
        <p className="mt-3 text-base font-semibold">{cat} elsewhere</p>{" "}
        <ul className="mt-2 flex flex-wrap gap-2">
          {sameCategory.map((c) => (
            <li key={c}>
              <IntentLink
                href={`/visa-bulletin/categories/${lineSlug(category, c)}`}
                className={buttonVariants({ variant: "outline", size: "default" })}
              >
                {cat} {LINE_COUNTRY_SHORT[c]}
              </IntentLink>{" "}
            </li>
          ))}
        </ul>{" "}
        <p className="mt-4 text-base font-semibold">Every category for {where}</p>{" "}
        <ul className="mt-2 flex flex-wrap gap-2">
          {sameCountry.map((c) => (
            <li key={c}>
              <IntentLink
                href={`/visa-bulletin/categories/${lineSlug(c, country)}`}
                className={buttonVariants({ variant: "outline", size: "default" })}
              >
                {LINE_CATEGORY_SHORT[c]}
              </IntentLink>{" "}
            </li>
          ))}
        </ul>
      </nav>

      <GuidesFor page={`/visa-bulletin/categories/${slug}`} />{" "}
      <DataProvenance
        datasets={family ? ["visa-bulletin", "uscis-family-awaiting-visa"] : ["visa-bulletin", "uscis-eb-awaiting-visa", "i485-inventory", "visa-issuances", ...(i140.length ? ["uscis-i140-places"] : [])]}
      />

      <ToolPageFooter
        currentHref={path}
        reading={[
          ...(family ? [{ href: "/visa-bulletin/family", label: "Family-sponsored cutoffs", note: "F1 to F4 by country, how far each moved, and how many approved petitions wait" }] : []),
          { href: `/visa-bulletin/${board.lastMonth}`, label: `The ${bulletinMonthLabel(board.lastMonth)} bulletin`, note: "every line in the newest bulletin, and what moved" },
          { href: "/visa-bulletin", label: "What the next bulletin usually does", note: "every earlier same-month bulletin, and the inventory ahead of each cutoff" },
          { href: "/guides/read-your-priority-date-history", label: "Read your priority date history", note: "how to read a cutoff's past without turning it into a promise" },
        ]}
      />
    </div>
  );
}

function rangeLabel(r: { low: number; high: number }): string {
  if (r.low === r.high) return r.low.toLocaleString("en-US");
  return `${r.low.toLocaleString("en-US")} to ${r.high.toLocaleString("en-US")}`;
}
