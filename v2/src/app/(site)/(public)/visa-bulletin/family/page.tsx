import { MONTH_NAMES, shiftMonth } from "@convex/lib/months";
import { FactRows } from "@/components/data/FactRows";
import { MoreText } from "@/components/data/MoreText";
import { easternDay } from "@convex/lib/time";
import { EarlierMonthFolds } from "@/components/bulletin/EarlierMonthFolds";
import { CountryColumns } from "@/components/bulletin/CountryColumns";
import { FamilyDateCheck } from "@/components/bulletin/FamilyDateCheck";
import { FamilyAwaiting } from "@/components/bulletin/FamilyAwaiting";
import { PickedLineAlertForm } from "@/components/tools/BulletinAlertForm";
import { PickedLineProvider } from "@/components/bulletin/PickedLine";
import { ConsularPauseNote } from "@/components/consular/ConsularPauseNote";
import type { Metadata } from "next";
import { UscisChartNote } from "@/components/bulletin/UscisChartNote";
import { STATE_BULLETIN_PAGE } from "@/lib/constants/officialPages";
import { getUscisCharts } from "@/lib/uscisChartsFetch";
import { IntentLink } from "@/components/ui/intent-link";

import { ChartTips } from "@/components/data/ChartTips";
import { DataProvenance } from "@/components/data/DataProvenance";
import { bulletinKindSearchHref, bulletinSearchHref } from "@/lib/bulletinSearch";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { COUNTRY_LABEL, gapLabel, sameMonthMoves } from "@/lib/bulletinNext";
import { cutoffLabel } from "@convex/lib/perm/calculators/priorityDate";
import { PhonePart } from "@/components/ui/phone-part";
import { FAMILY_WHO, LINE_CATEGORY_SHORT } from "@/lib/bulletinLines";
import { formatMonth } from "@/lib/dolFormat";
import { FAMILY_ALERT_CATEGORIES, linePath } from "@convex/lib/bulletinLineNames";
import { openGraphBase } from "@/lib/openGraphBase";
import { BOARD_COUNTRIES, getFamilyLinePace, pastYearMove, summariseBulletins, type BoardCell } from "@/lib/db/bulletin";
import { getFamilyBulletinSeries } from "@/lib/db/publicData";
import { getFamilyAwaitingVisa } from "@/lib/db/uscisQuarterly";
import { softFail } from "@/lib/softRead";
import { withSocialCard } from "@/lib/socialCard";
import { SITE_URL } from "@/lib/constants/site";
import { ScrollBox } from "@/components/ui/scroll-box";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { GuideNext } from "@/components/content/GuideNext";
import { PagePicture } from "@/components/ui/page-picture";
import { CutoffBar, CutoffKey } from "@/components/tools/placeInLine/CutoffBar";
import { cutoffZones } from "@/lib/placeInLine";
import { GuidesFor } from "@/components/content/GuidesFor";

/**
 * Family-sponsored cutoff history from the bulletin archive.
 *
 * The counterpart of the employment-based tools, built from the same 84-plus
 * bulletins, and deliberately smaller: USCIS publishes no I-485 inventory by
 * priority date for family categories, so there is no queue position to
 * compute and none is offered. The date check's estimate is the cutoff's own
 * pace, shown only with its test on past family bulletins. What the archive does hold is every cutoff
 * State printed, which is what a family petitioner can actually check.
 */

const TITLE = "Family-Sponsored Visa Bulletin History";
const DESCRIPTION =
  "Family-sponsored cutoffs (F1, F2A, F2B, F3, F4) by country from the visa bulletin archive: the latest dates, how far each moved, and every retrogression.";
const PATH = "/visa-bulletin/family";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/visa-bulletin/family" },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
}, "visa-bulletin-family");

export const revalidate = 86400;

const ORDER: readonly string[] = FAMILY_ALERT_CATEGORIES;
const CATEGORY: Record<string, { label: string; who: string }> = Object.fromEntries(
  ORDER.map((c) => [c, { label: LINE_CATEGORY_SHORT[c] ?? c, who: FAMILY_WHO[c] ?? "" }]),
);

/** "13 years, 8 months". */
const monthsInWords = (months: number) => gapLabel({ years: Math.floor(months / 12), rest: months % 12 });

/** "3 months forward", "12 days back", "no move". */
function yearWords(days: number): string {
  if (days === 0) return "no move";
  const size = Math.abs(days) < 31 ? `${Math.abs(days)} ${Math.abs(days) === 1 ? "day" : "days"}` : monthsInWords(Math.round(Math.abs(days) / 30.44));
  return `${size} ${days > 0 ? "forward" : "back"}`;
}

function Movement({ cell, name, href, page, lastMonth }: { cell: BoardCell | null; name: string; href: string; page: string; lastMonth: string }) {
  if (!cell) return <span className="text-muted-foreground">not listed</span>;
  const moved =
    cell.movedDays === null || cell.spanMonths === null
      ? null
      : `${monthsInWords(Math.round(Math.abs(cell.movedDays) / 30.44))} ${cell.movedDays >= 0 ? "forward" : "back"}`;
  const year = pastYearMove(cell, lastMonth);
  // The pace, drawn: days the cutoff moved per calendar day held. A full bar
  // kept up with the calendar; a short one fell behind; red went backward.
  const pace =
    cell.movedDays === null || !cell.spanMonths ? null : cell.movedDays / (cell.spanMonths * 30.44);
  const rate = pace === null || pace < 0 ? "" : `, ${Math.round(pace * 120) / 10} months a year`;
  return (
    <>
      <IntentLink href={page} className="link inline-flex min-h-11 items-center font-mono">
        <span className="sr-only">{`${name}: `}</span>
        {cutoffLabel(cell.latest)}
      </IntentLink>{" "}
      {year !== null ? (
        <span className="mt-1 block text-sm font-semibold">
          <span className="sr-only">{"Past 12 months: "}</span>
          {yearWords(year)}
        </span>
      ) : null}{" "}
      {/* The bar and its words together are the tap target: the days, the span and a way to every month. */}
      {pace !== null && moved ? (
        <span
          className="mt-1.5 flex min-h-11 w-full max-w-[9rem] cursor-pointer flex-col justify-center"
          data-tip={`${name}\n${Math.abs(cell.movedDays!).toLocaleString("en-US")} days ${cell.movedDays! >= 0 ? "forward" : "back"}\nover ${cell.spanMonths} months`}
          data-href={href}
          data-open={`every month of ${name}`}
        >
          <span aria-hidden="true" className="block h-2 w-full border border-input bg-background">
            <span
              className={`block h-full ${pace < 0 ? "bg-data-bad-ink" : "bg-primary"}`}
              style={{ width: `${Math.max(3, Math.min(100, Math.abs(pace) * 100))}%` }}
            />
          </span>{" "}
          <span className="mt-1 block text-sm text-muted-foreground">{`${moved}${rate}`}</span>
        </span>
      ) : null}{" "}
      {cell.retrogressions.length > 0 ? (
        <span className="block text-sm text-muted-foreground">
          {cell.retrogressions.length} {cell.retrogressions.length === 1 ? "retrogression" : "retrogressions"}
        </span>
      ) : null}
    </>
  );
}

/** Each family line's two cutoffs today, drawn on one shared scale, for births outside the four countries listed apart. */
function WhereLinesStand({ finalAction, datesForFiling, lastMonth }: { finalAction: BoardCell[]; datesForFiling: BoardCell[]; lastMonth: string }) {
  const today = easternDay();
  const of = (cells: BoardCell[], category: string) => cells.find((c) => c.category === category && c.country === "worldwide")?.latest ?? null;
  const lines = ORDER.map((category) => ({ category, final: of(finalAction, category), filing: of(datesForFiling, category) }));
  const since = lines.flatMap(({ final, filing }) => [final, filing].flatMap((c) => (c?.kind === "date" ? [c.iso] : []))).sort()[0];
  const bars = lines.flatMap((l) => {
    const zones = cutoffZones(l.final, l.filing, null, today, since);
    return zones ? [{ ...l, zones }] : [];
  });
  if (bars.length === 0) return null;
  return (
    <section className="mt-8 max-w-3xl" data-answer="">
      <h2 className={SECTION_TITLE}>{`Who's waiting in the ${formatMonth(lastMonth)} bulletin`}</h2>{" "}
      <p className="mt-2 text-base text-soft">Priority dates, oldest on the left, for births outside China, India, Mexico and the Philippines.</p>{" "}
      <CutoffKey className="mt-3" />{" "}
      <div className="mt-4 grid grid-cols-1 gap-3 [&>*]:min-w-0">
        {bars.map(({ category, final, filing, zones }) => (
          <div key={category}>
            <p className="mb-1 text-base font-bold">{`${CATEGORY[category]?.label ?? category}: ${CATEGORY[category]?.who ?? ""}`}</p>{" "}
            <CutoffBar zones={zones} label={`${CATEGORY[category]?.label ?? category}: approval cutoff ${cutoffLabel(final)}, filing cutoff ${cutoffLabel(filing)}`} />
          </div>
        ))}
      </div>
    </section>
  );
}

function Board({ cells, lastMonth, title, note }: { cells: BoardCell[]; lastMonth: string; title: string; note: string }) {
  // The month the movement is measured from: the longest any of the chart's lines has been dated.
  const months = Math.max(0, ...cells.map((c) => c.spanMonths ?? 0));
  return (
    <section className="mt-10">
      <h2 className={SECTION_TITLE}>{title}</h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">{note}</p>{" "}
      <p className="mt-2 max-w-3xl text-base font-semibold">The bold words under each date are its move in the past 12 months.</p>{" "}
      <ChartTips label={`${title}: how far each line moved`}>
      <CountryColumns countries={BOARD_COUNTRIES.map((key) => ({ key, label: COUNTRY_LABEL[key] }))}>
      <ScrollBox cue label={title} className="mt-4 overscroll-x-none">
        <table className="w-full sm:min-w-[720px] border-t-2 border-[var(--object-border)] text-sm">
          <thead className="dark border-b border-black bg-[#141414] text-foreground">
            <tr>
              <th className="p-3 text-left text-sm">Category{" "}</th>
              {BOARD_COUNTRIES.map((c) => (
                <th key={c} data-col={c} className="p-3 text-left text-sm">
                  {COUNTRY_LABEL[c]}{" "}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ORDER.map((cat) => (
              <tr key={cat} className="border-t-2 border-border align-top">
                <td className="p-3">
                  <span className="font-semibold">{CATEGORY[cat]?.label ?? cat}</span>{" "}
                  <span className="block text-sm text-muted-foreground">{CATEGORY[cat]?.who ?? ""}</span>{" "}
                </td>
                {BOARD_COUNTRIES.map((country) => (
                  <td key={country} data-col={country} className="p-3 max-sm:w-[55%]">
                    <Movement
                      cell={cells.find((x) => x.category === cat && x.country === country) ?? null}
                      name={`${CATEGORY[cat]?.label ?? cat} ${COUNTRY_LABEL[country]}`}
                      href={bulletinSearchHref(cat, country, "family")}
                      page={linePath(cat, country)}
                      lastMonth={lastMonth}
                    />{" "}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>
      </CountryColumns>
      </ChartTips>{" "}
      {/* The legend after the cutoffs: on a phone the chart comes right under its title and meaning. */}
      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
        {`That move is this bulletin's date against ${formatMonth(shiftMonth(lastMonth, -12))}'s: what happened, not a forecast. `}
        {months ? `The bar under it is how far the date has moved since ${formatMonth(shiftMonth(lastMonth, -months))}. A retrogression is a month it went backwards. ` : null}
        A full bar is 12 months a year or more, the pace that keeps up with the calendar; half is six months a year. Red
        means the date ended further back than it started.
      </p>
    </section>
  );
}

export default async function FamilyBulletinPage() {
  const [series, uscisCharts, awaiting, pace] = await Promise.all([
    getFamilyBulletinSeries(),
    getUscisCharts(),
    // How many approved petitions wait behind these cutoffs. A failed read loses only its section.
    getFamilyAwaitingVisa().catch(softFail("visa-bulletin/family.awaiting", null)),
    getFamilyLinePace().catch(softFail("visa-bulletin/family.pace", null)),
  ]);
  const board = summariseBulletins(series);
  // The date check reads the newest bulletin alone, so only that month travels to the browser.
  const newest = board ? series.find((b) => b.bulletinMonth === board.lastMonth) : undefined;
  // What each earlier bulletin for the coming calendar month did, category by category.
  const nextMonth = board ? Number(shiftMonth(board.lastMonth, 1).slice(5, 7)) : 0;
  const earlier = board
    ? ORDER.map((category) => ({
        key: category,
        label: `${CATEGORY[category]?.label ?? category}: ${CATEGORY[category]?.who ?? ""}`,
        rows: BOARD_COUNTRIES.map((country) => ({
          country,
          cutoff: board.finalAction.find((c) => c.category === category && c.country === country)?.latest ?? null,
          moves: sameMonthMoves(series, "finalAction", category, country, nextMonth),
        })),
      }))
    : [];
  const dataset = {
    "@context": "https://schema.org",
    "@type": "Dataset" as const,
    name: "Family-sponsored visa bulletin cutoff history",
    description: DESCRIPTION,
    url: `${SITE_URL}${PATH}`,
    // "Organization", NOT "GovernmentOrganization". Search Console rejected the
    // subtype on /perm-processing-times as "Invalid object type for field
    // creator": Google's Dataset parser matches the type literally and does
    // not walk the schema.org hierarchy, so the more precise answer is the
    // rejected one. The name still says which agency.
    creator: { "@type": "Organization" as const, name: "U.S. Department of State, Bureau of Consular Affairs" },
    // `license` is a recommended Dataset property, and Search Console reports
    // any Dataset without one. Every other page builds its schema through
    // `getDatasetSchema`, which emits it; this page hand-rolls its own and
    // inherits none of the shared defaults, so it states it here. The same
    // shape of omission is why the `creator` note above exists.
    license: `${SITE_URL}/terms#intellectual-property`,
    isBasedOn: STATE_BULLETIN_PAGE,
    spatialCoverage: { "@type": "Place" as const, name: "United States" },
    temporalCoverage: board ? `${board.firstMonth}/${board.lastMonth}` : undefined,
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={dataset} />
      <header>
        <PagePicture name="family" />{" "}
        <h1 className={PAGE_TITLE}>Family-sponsored cutoffs, month by month</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          {board
            ? `How far each family cutoff has moved, and when it went back, in ${board.bulletinCount} bulletins from ${formatMonth(board.firstMonth)} to ${formatMonth(board.lastMonth)}.`
            : "The family charts are being read from the bulletin archive. Check back shortly."}
        </p>{" "}
        <MoreText gist="Spouses, parents and unmarried children under 21 of citizens have no cutoff." className="mt-3">
          <p className="text-base leading-relaxed text-soft">
          <KeepWhole>
            {"The spouse, parent or unmarried child under 21 of a U.S. citizen isn't in these charts. A visa number is always available to them, so there's no cutoff to wait for."}
          </KeepWhole>
        </p>
        </MoreText>{" "}
      </header>

      {board ? <WhereLinesStand finalAction={board.finalAction} datesForFiling={board.datesForFiling} lastMonth={board.lastMonth} /> : null}{" "}

      {board ? (
        <PickedLineProvider initial={{ category: "F2A", country: "worldwide" }}>
          {newest ? (
            <FamilyDateCheck
              newest={newest}
              categories={ORDER.map((code) => ({ code, label: CATEGORY[code]?.label ?? code, who: CATEGORY[code]?.who ?? "" }))}
              today={easternDay()}
              uscisMonth={uscisCharts?.month ?? null}
              uscisChart={uscisCharts?.family ?? null}
              pace={pace}
              className="mt-8"
            />
          ) : null}{" "}
          <Board
            cells={board.finalAction}
            lastMonth={board.lastMonth}
            title={`Final action dates, ${formatMonth(board.lastMonth)}`}
            note="The cutoff a priority date has to be earlier than for the case to be approved."
          />{" "}
          <p className="mt-1">
            <IntentLink href={bulletinKindSearchHref("family")} className="link inline-flex min-h-11 items-center font-semibold">
              Filter, sort and download every family cutoff
            </IntentLink>
          </p>{" "}
          {/* The next step for the reader's own line, right under the chart it watches. */}
          <div id="bulletin-alert" className="mt-8 max-w-3xl scroll-mt-24">
            <PickedLineAlertForm source="visa-bulletin/family" channels />
          </div>{" "}
          {/* The final action dates first on a phone; which chart USCIS takes and the consulate pause come before the
              dates for filing they qualify. */}
          <UscisChartNote charts={uscisCharts} only="family" className="mt-8" />
          <ConsularPauseNote className="mt-6" />{" "}
          <PhonePart shutOn="both" title={`Dates for filing, ${formatMonth(board.lastMonth)}`} line={`F2A, rest of world: ${cutoffLabel(board.datesForFiling.find((c) => c.category === "F2A" && c.country === "worldwide")?.latest ?? null)}.`} className="mt-10">
            <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
          <Board
            cells={board.datesForFiling}
            lastMonth={board.lastMonth}
            title={`Dates for filing, ${formatMonth(board.lastMonth)}`}
            note="The chart USCIS sometimes lets applicants file an I-485 against, ahead of final action. USCIS decides each month whether it applies. The bulletin doesn't."
          />
            </div>
          </PhonePart>
        </PickedLineProvider>
      ) : null}

      {board ? (
        <PhonePart shutOn="both" title={`What earlier ${MONTH_NAMES[nextMonth - 1]} bulletins did`} line={`${series.filter((b) => Number(b.bulletinMonth.slice(5, 7)) === nextMonth).length} earlier ${MONTH_NAMES[nextMonth - 1]} bulletins, category by category.`} className="mt-10">
          <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
        <section className="mt-10">
          <h2 className={SECTION_TITLE}>What earlier {MONTH_NAMES[nextMonth - 1]} bulletins did</h2>{" "}
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
            Final action dates in every earlier {MONTH_NAMES[nextMonth - 1]} bulletin we hold, each measured against the month
            before it. It&apos;s what happened, not a forecast.
          </p>{" "}
          <EarlierMonthFolds sections={earlier} month={MONTH_NAMES[nextMonth - 1]!} newest={formatMonth(board.lastMonth) ?? board.lastMonth} />
        </section>
          </div>
        </PhonePart>
      ) : null}{" "}

      {awaiting ? <FamilyAwaiting data={awaiting} names={CATEGORY} /> : null}

      <section className="mt-10 max-w-3xl">
        <h2 className={SECTION_TITLE}>What this page doesn&apos;t do</h2>{" "}
        <FactRows
          className="mt-4"
          rows={[
            {
              label: "Your place in line",
              body: (
                <KeepWhole>
                  {"USCIS publishes its I-485 inventory by priority date only for employment categories, so a family “queue position” from any source is a guess."}
                </KeepWhole>
              ),
            },
            { label: "A promised date", body: "When the date check says when a cutoff may reach your date, it's the cutoff's own past pace, with how far off that pace has been." },
            {
              label: "On other pages",
              body: (
                <>
                  <IntentLink href="/tools/i485-queue-position#bulletin" className="link">
                    The employment cutoffs, month by month
                  </IntentLink>{" "}
                  and{" "}
                  <IntentLink href="/visa-bulletin" className="link">
                    the next bulletin
                  </IntentLink>
                  . Each bulletin is read from the State Department&apos;s pages the day it appears.
                </>
              ),
            },
          ]}
        />
      </section>
      <GuideNext slug="marrying-a-us-citizen">{"Marrying a US citizen or permanent resident"}</GuideNext>{" "}
      <GuidesFor page="/visa-bulletin/family" skip={["marrying-a-us-citizen"]} />{" "}
      {awaiting ? <DataProvenance datasets={["visa-bulletin", "uscis-family-awaiting-visa"]} /> : null}
    </div>
  );
}
