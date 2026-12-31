/**
 * The next visa bulletin, computed from the ones already held.
 *
 * WHY THIS PAGE. The seasonal question ("what will the October bulletin do,
 * and when does it come out") is asked in every immigration subreddit each
 * September, and the pages that answer it are dated prediction articles that
 * go stale the morning the bulletin publishes. This one is evergreen: it
 * reads the archived series (every bulletin since October 2014) and USCIS's
 * monthly I-485 inventory, both of which the ingests keep current, and it
 * changes state on its own. Before the bulletin: what every earlier bulletin
 * for that calendar month did, per category and country, beside the inventory
 * ahead of the current cutoff. After it lands: the same tables with the new
 * bulletin's moves in them, and the page rolls forward to the month after.
 *
 * Nothing here forecasts. A "same-month move" is arithmetic over a closed
 * window, printed with its count so a reader can see how thin seven data
 * points are, and every non-date transition is named rather than numbered.
 */

import { EarlierMonthFolds, cutoffLabel, datedMove, moveLabel } from "@/components/bulletin/EarlierMonthFolds";
import { CountryColumns } from "@/components/bulletin/CountryColumns";
import { PickCutoff } from "@/components/bulletin/PickCutoff";
import { CutoffsOverTime } from "@/components/bulletin/CutoffsOverTime";
import { PickedLineProvider } from "@/components/bulletin/PickedLine";
import { STATE_BULLETIN_PAGE } from "@/lib/constants/officialPages";
import { cellsOf, LINE_COUNTRIES, lineOf, packLine } from "@/lib/bulletinLineHistory";
import { dayNumber } from "@convex/lib/time";
import { TwoCountries } from "@/components/bulletin/TwoCountries";
import { PhoneFold } from "@/components/ui/phone-fold";
import { PhonePart } from "@/components/ui/phone-part";
import { SectionFold } from "@/components/ui/section-fold";
import { ConsularPauseNote } from "@/components/consular/ConsularPauseNote";
import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { BulletinMonthStrip } from "@/components/data/BulletinMonthStrip";

import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { DataProvenance } from "@/components/data/DataProvenance";
import { ChapterFold } from "@/components/entities/ChapterFold";
import { BulletinAlertFormFromUrl } from "@/components/tools/BulletinAlertForm";
import { OwnLineLinks } from "@/components/search/OwnLines";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { FaqList } from "@/components/tools/FaqList";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { getVisaBulletinSeries, getI485Cells } from "@/lib/db/publicData";
import { getVisaAnnualLimits } from "@/lib/db/visaLimits";
import { latestLimits, latestUsage } from "@/lib/visaLimits";
import { formatInt } from "@/lib/format";
import { getBulletinBoard, BOARD_COUNTRIES, type BoardCell } from "@/lib/db/bulletin";
import { StateNotes } from "@/components/bulletin/StateNotes";
import { UscisChartNote } from "@/components/bulletin/UscisChartNote";
import { getUscisCharts } from "@/lib/uscisChartsFetch";
import { computeI485Position } from "@/lib/i485/position";
import { BulletinRelease } from "@/components/bulletin/BulletinRelease";
import { BULLETIN_CAPTURES_MEASURED, BULLETIN_FIRST_CAPTURES } from "@/lib/bulletinCaptures";
import { ordinal, releaseByDay, releaseSummary } from "@/lib/bulletinRelease";
import { waitingCheck } from "@/lib/bulletinReadCheck";
import { getBulletinRead } from "@/lib/db/bulletinReadCheck";
import { emailStamp } from "@/lib/time";
import {
  sameMonthMoves,
  type SameMonthMove, cutoffFaqs, cutoffSentences, trendOfMove } from "@/lib/bulletinNext";
import { parseCutoff, type CountryKey } from "@/lib/perm";
import { MoreText } from "@/components/data/MoreText";
import { FinePrint } from "@/components/data/FinePrint";
import { ScrollBox } from "@/components/ui/scroll-box";
import { MONTH_NAMES, shiftMonth } from "@convex/lib/months";
import { softFail } from "@/lib/softRead";
import { StepBothSources } from "@/components/community/StepBothSources";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { pdHref } from "@/lib/priorityDateCohorts";
import ShareButtons from "@/components/content/ShareButtons";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { SkipTheWait } from "@/components/tools/SkipTheWait";
import { PagePicture } from "@/components/ui/page-picture";
import { GuidesFor } from "@/components/content/GuidesFor";

const TITLE = "The Next Visa Bulletin, From Every Past One";
const DESCRIPTION =
  "Pick your category and country to see if your priority date is current, how far the cutoff moved, and what past bulletins did in the same month.";

/** The title names the newest month, as the heading does, in the words people search. The month's own page
 *  (/visa-bulletin/[month]) lists every cutoff; this one is for checking your own date. */
export async function generateMetadata(): Promise<Metadata> {
  const series = await getVisaBulletinSeries().catch(softFail("visa-bulletin/page.generateMetadata", []));
  const last = series[series.length - 1];
  const title = last ? `${monthLabel(last.bulletinMonth)} Visa Bulletin: Check Your Date` : TITLE;
  return withSocialCard(
    {
      title,
      description: DESCRIPTION,
      alternates: { canonical: "/visa-bulletin" },
      openGraph: { ...openGraphBase, title: `${title} | PERM Tracker`, description: DESCRIPTION, url: "/visa-bulletin" },
    },
    "visa-bulletin",
  );
}

const SERVED_CATEGORY = "EB2";
/** Three years and the month they're measured from. */
const SERVED_MONTHS = 37;
/** Two years of bulletins and the one they start from. */
const TRAIL_MONTHS = 25;

// The bulletin changes monthly and the inventory monthly; a day bounds the
// staleness far below either, and the bulletin ingest revalidates on demand.
export const revalidate = 86400;

/** `code` is how the label starts: all a phone's narrow first column shows. */
const CATEGORIES: readonly { key: string; label: string; code: string; i485: string }[] = [
  { key: "EB1", label: "EB-1 priority workers", code: "EB-1", i485: "EB1" },
  { key: "EB2", label: "EB-2 advanced degree and NIW", code: "EB-2", i485: "EB2" },
  { key: "EB3", label: "EB-3 skilled and professional", code: "EB-3", i485: "EB3" },
  { key: "EW3", label: "EB-3 other workers", code: "EB-3 other", i485: "EW3" },
  { key: "EB4", label: "EB-4 special immigrants", code: "EB-4", i485: "EB4" },
  { key: "CRW", label: "EB-4 certain religious workers", code: "EB-4 religious", i485: "CRW" },
  { key: "EB5", label: "EB-5 unreserved", code: "EB-5", i485: "EB5U" },
  { key: "EB5R", label: "EB-5 rural set-aside", code: "EB-5 rural", i485: "EB5R" },
  { key: "EB5HU", label: "EB-5 high-unemployment set-aside", code: "EB-5 high-unemployment", i485: "EB5HU" },
  { key: "EB5I", label: "EB-5 infrastructure set-aside", code: "EB-5 infrastructure", i485: "EB5I" },
];

const COUNTRY_LABEL: Record<CountryKey, string> = {
  worldwide: "Rest of world",
  china: "China",
  india: "India",
  mexico: "Mexico",
  philippines: "Philippines",
};

/** USCIS spells the countries its own way in the inventory workbook. */
const I485_COUNTRY: Record<CountryKey, string> = {
  worldwide: "Rest of the World",
  china: "China",
  india: "India",
  mexico: "Mexico",
  philippines: "Philippines",
};

/** 1..12 -> name; a value outside the range is a data defect and prints as such. */
function monthName(n: number): string {
  return MONTH_NAMES[n - 1] ?? `month ${n}`;
}

function monthLabel(ym: string): string {
  return `${monthName(Number(ym.slice(5, 7)))} ${ym.slice(0, 4)}`;
}

/** A cell's ground by what the line did: forward lime, back red, the rest plain. */
function moveTone(m: SameMonthMove | null | undefined): string {
  switch (m?.kind) {
    case "advanced":
    case "went-current":
    case "opened":
      return "bg-primary text-black [&_*]:text-black";
    case "retrogressed":
    case "retrogressed-from-current":
    case "shut":
      return "bg-data-bad text-black [&_*]:text-black";
    default:
      return "";
  }
}

const FAQS = [
  {
    q: "When does the next visa bulletin come out?",
    a: "The State Department publishes each month's bulletin during the month before it, usually in the middle of the month, and doesn't announce a date. The only publication evidence this site holds is the day the Internet Archive first captured each bulletin, printed above as a floor: the bulletin existed by that day, and may have been out earlier.",
  },
  {
    q: "Is this a prediction?",
    a: "No. It's what every earlier bulletin for the same calendar month did, measured from the month before it, with the count of bulletins behind each figure. Seven data points describe seven years. They don't promise an eighth. The inventory column is USCIS's own count of applications ahead of the current cutoff.",
  },
  {
    q: "Why does October matter more than other months?",
    a: "The federal fiscal year starts October 1 with a fresh annual allocation of employment-based visa numbers, plus whatever family-sponsored numbers went unused in the year just ended. Categories that were shut or held for the last months of a fiscal year usually reopen or advance in October. The number of spillover visas isn't known on the day the bulletin publishes.",
  },
  {
    q: "What does ‘applications ahead of the cutoff’ mean?",
    a: "USCIS publishes, monthly, how many adjustment-of-status applications it holds pending by category, country and priority-date month. The column counts the ones with a priority date earlier than the current cutoff, which is the queue a visa number has to clear before the cutoff can move past them. It's a floor: USCIS withholds small cells.",
  },
] as const;

interface Row {
  country: CountryKey;
  cell: BoardCell | null;
  moves: SameMonthMove[];
  ahead: { low: number; high: number; exact: boolean } | null;
}

export default async function VisaBulletinPage() {
  const [series, board, cells, limitsDoc, uscisCharts, check] = await Promise.all([
    // The archive's reads throw: caught, a refresh during a database blip stored
    // "not available" for a day. Thrown, the last good page stays.
    getVisaBulletinSeries(),
    getBulletinBoard(),
    getI485Cells().catch(softFail("visa-bulletin/page.getI485Cells", {} as Record<string, [number, number, number, number][]>)),
    getVisaAnnualLimits().catch(softFail("visa-bulletin/page.getVisaAnnualLimits", null)),
    getUscisCharts(),
    // Our daily read of State's page. Without it, the page falls back to the past years' release days.
    getBulletinRead().catch(softFail("visa-bulletin/page.getBulletinRead", null)),
  ]);
  const spill = latestLimits(limitsDoc);
  const usage = latestUsage(limitsDoc);
  // The cutoffs people ask about most, answered from the newest bulletin, ahead of the page's standing questions.
  const faqs = board ? [...cutoffFaqs(board), ...FAQS] : [...FAQS];
  const faqSchema = getFAQPageSchema(faqs.map((f) => ({ question: f.q, answer: f.a })));

  if (series.length === 0 || !board) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6">
        <PagePicture name="month" />{" "}
        <h1 className={PAGE_TITLE}>The next visa bulletin</h1>{" "}
        <p className="mt-4 text-base text-soft">
          The bulletin archive isn&apos;t available right now. The State Department publishes the current bulletin at{" "}
          <a href={STATE_BULLETIN_PAGE} className="link" rel="noopener" target="_blank">travel.state.gov</a>.
        </p>
      </div>
    );
  }

  const last = series[series.length - 1]!;
  const next = shiftMonth(last.bulletinMonth, 1);
  const targetMonth = Number(next.slice(5, 7));
  const isFiscalStart = targetMonth === 10;
  // When a bulletin comes out, from each one's FIRST archive capture (a floor
  // on publication). The stored `archived_at` is the LATEST capture, which
  // mostly falls after the bulletin's own month began and says nothing.
  const release = releaseSummary(BULLETIN_FIRST_CAPTURES);
  // The question a visitor in the month before brings: is the next one out, and when will it be?
  const waiting = waitingCheck(next, check);
  const dueIn = monthName(targetMonth === 1 ? 12 : targetMonth - 1);
  const inventoryAsOf = Object.keys(cells).length ? "USCIS's newest monthly inventory" : null;

  const sections = CATEGORIES.map((cat) => {
    const rows: Row[] = BOARD_COUNTRIES.map((country) => {
      const cell = board.finalAction.find((c) => c.category === cat.key && c.country === country) ?? null;
      const moves = sameMonthMoves(series, "finalAction", cat.key, country, targetMonth);
      let ahead: Row["ahead"] = null;
      if (cell && cell.latest.kind === "date") {
        const [y, m] = cell.latest.iso.split("-").map(Number) as [number, number];
        const pos = computeI485Position(cells, I485_COUNTRY[country], cat.i485, y, m);
        if (pos) ahead = { low: pos.low, high: pos.high, exact: pos.exact };
      }
      return { country, cell, moves, ahead };
    });
    return { ...cat, rows };
  });

  const twoCountries = CATEGORIES.flatMap((cat) =>
    BOARD_COUNTRIES.flatMap((country) => {
      const finalAction = board.finalAction.find((c) => c.category === cat.key && c.country === country);
      const filing = board.datesForFiling.find((c) => c.category === cat.key && c.country === country);
      return finalAction || filing
        ? [{ category: cat.key, country, finalAction: cutoffLabel(finalAction?.latest ?? null), datesForFiling: cutoffLabel(filing?.latest ?? null), cutoff: finalAction?.latest ?? null }]
        : [];
    }),
  );

  // The newest bulletin's own moves, so the day it lands the page leads with
  // what it did rather than with what the month before might do.
  const latestMoves = CATEGORIES.map((cat) => ({
    ...cat,
    rows: BOARD_COUNTRIES.map((country) => ({
      country,
      move: sameMonthMoves(series, "finalAction", cat.key, country, Number(last.bulletinMonth.slice(5, 7))).find((m) => m.bulletinMonth === last.bulletinMonth) ?? null,
    })),
  }));

  const said = cutoffSentences(board);

  // The chart's first drawing: the card's starting category, every country, the last three years. The rest is fetched.
  const servedLines = Object.fromEntries(
    LINE_COUNTRIES.map((country) => [country, packLine(cellsOf(lineOf("employment", SERVED_CATEGORY, country, series), SERVED_MONTHS))]),
  ) as Record<CountryKey, ReturnType<typeof packLine>>;

  // The picked line's own cutoffs over the last two years, from its newest bulletin that printed no date (Current,
  // Unavailable): a line of dates can't cross one.
  const trailOf = (category: string, country: CountryKey) => {
    const { from, finalAction } = cellsOf(lineOf("employment", category, country, series), TRAIL_MONTHS);
    const dates = finalAction.map((cell) => {
      const cutoff = parseCutoff(cell);
      return cutoff?.kind === "date" ? dayNumber(cutoff.iso) : null;
    });
    const start = dates.lastIndexOf(null) + 1;
    const days = dates.slice(start).filter((day) => day !== null);
    return days.length > 2 ? { from: shiftMonth(from, start), days } : null;
  };

  // One list for both pickers, so the page's data carries each line once.
  const pickRows = twoCountries.map((r) => {
    const move = latestMoves.find((s) => s.key === r.category)?.rows.find((m) => m.country === r.country)?.move ?? null;
    return { ...r, trend: move ? trendOfMove(move.kind, move.movedDays) : null, held: move?.kind === "held", trail: trailOf(r.category, r.country) };
  });

  const eb2 = (country: string) => twoCountries.find((r) => r.category === "EB2" && r.country === country)?.finalAction;
  const [india, others] = [eb2("india"), eb2("worldwide")];
  const twoCountriesLine =
    india && others
      ? `EB-2 final action in ${monthLabel(last.bulletinMonth)}: India ${india}, all other countries ${others}.`
      : `Every category in the ${monthLabel(last.bulletinMonth)} bulletin, for the two you pick.`;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-8 sm:px-6 sm:pb-24">
      <JsonLdScript schema={faqSchema} />

      {/* Two lines at most on a phone: the searched words alone, the past bulletins said in the lead under it. */}
      <PagePicture name="month" />{" "}
      <h1 className={PAGE_TITLE}>{`${monthLabel(last.bulletinMonth)} visa bulletin`}</h1>{" "}
      {/* The reader's own line first: their category and country, with its cutoff in big type. */}
      <p className="mt-5 max-w-3xl text-lg leading-relaxed">
        Is your priority date before the cutoff?
      </p>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
        Pick your category and country of birth below, or see{" "}
        <Link href="/visa-bulletin/categories" className="link">
          every cutoff it prints
        </Link>
        .
      </p>{" "}
      {/* One pick for the answer, the chart and the email alert, so nobody signs up for a line they didn't pick. */}
      <PickedLineProvider>
      {pickRows.length > 0 ? <PickCutoff month={monthLabel(last.bulletinMonth)} rows={pickRows} /> : null}{" "}
      {/* The same answer in words, for a reader who wants the bulletin and not one line of it. */}
      {said ? (
        <MoreText gist="The main cutoffs in words." className="mt-5">
          <p className="max-w-3xl text-base leading-relaxed">
            <KeepWhole>{said}</KeepWhole>
          </p>
        </MoreText>
      ) : null}{" "}
      {pickRows.length > 0 ? (
        <PhonePart title="Compare countries over time" line="Each category's cutoff for each country, month by month." className="max-sm:mt-6">
          <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
            <CutoffsOverTime
              categories={[...new Set(pickRows.map((r) => r.category))]}
              served={{ category: SERVED_CATEGORY, lines: servedLines }}
              newest={last.bulletinMonth}
            />
          </div>
        </PhonePart>
      ) : null}{" "}

      {latestMoves.some((s) => s.rows.some((r) => r.move)) ? (
        <>
          <PhoneFold
            anchored
            row
            className="mt-12"
            title={
              <h2 className={SECTION_TITLE}>
                What the {monthLabel(last.bulletinMonth)} bulletin did
              </h2>
            }
          >
          <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">
            Final action dates, each measured against {monthLabel(shiftMonth(last.bulletinMonth, -1))}.
          </p>{" "}
          <ul aria-hidden="true" className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <li className="inline-flex items-center gap-1.5">
              <span className="size-3 border-input bg-primary border" /> Moved forward
            </li>{" "}
            <li className="inline-flex items-center gap-1.5">
              <span className="size-3 border-input bg-data-bad border" /> Moved back or shut
            </li>{" "}
            <li className="inline-flex items-center gap-1.5">
              <span className="size-3 border-input bg-card border" /> Unchanged or current
            </li>
          </ul>
          <CountryColumns countries={BOARD_COUNTRIES.map((key) => ({ key, label: COUNTRY_LABEL[key] }))}>
          <ScrollBox cue label={`What the ${monthLabel(last.bulletinMonth)} bulletin did`} className="mt-3 overscroll-x-none">
            <table className="w-full border-t-2 border-[var(--object-border)] text-sm sm:min-w-[640px]">
              <thead className="dark border-b border-black bg-[#141414] text-foreground">
                <tr>
                  <th className="p-3 text-left text-sm">Category{" "}</th>
                  {BOARD_COUNTRIES.map((c) => (
                    <th key={c} data-col={c} className="p-3 text-left text-sm">{COUNTRY_LABEL[c]}{" "}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {latestMoves.map((s) => (
                  <tr key={s.key} className="border-t-2 border-border">
                    <td className="p-3 font-semibold max-sm:w-28">
                      {/* The whole name on a computer; a phone's narrow column draws the short one. */}
                      <span className="sm:hidden">{s.code}</span>{" "}
                      <span className="max-sm:hidden">{s.label}</span>{" "}
                    </td>
                    {s.rows.map((r) => (
                      <td key={r.country} data-col={r.country} className={`p-3 ${moveTone(r.move)}`}>
                        {r.move ? <span className="whitespace-nowrap font-mono">{moveLabel(r.move)}</span> : <span className="text-muted-foreground">not listed</span>}{" "}
                        {r.move && datedMove(r.move) ? <span className="block whitespace-nowrap text-sm text-muted-foreground">{cutoffLabel(r.move.to)}</span> : null}
                      {" "}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollBox>
          </CountryColumns>
          </PhoneFold>
        </>
      ) : null}{" "}
      <StateNotes month={last.bulletinMonth} className="mt-8" />{" "}
      {/* Where the reader's own date stands, as two ways in right after the answer. */}
      <nav aria-label="Your priority date" className="mt-5 grid max-w-3xl grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        {[
          { href: "/tools/i485-queue-position", name: "Your place in the green card line", note: "Your priority date against this bulletin and every one before it, and everyone in your line ahead of it." },
        ].map((l) => (
          <IntentLink key={l.href} href={l.href} className="object group flex min-h-11 items-start justify-between gap-3 p-4 hover:bg-tint">
            <span className="min-w-0">
              <span className="block font-heading text-base font-bold group-hover:underline">{l.name}</span>{" "}
              <span className="mt-1 block text-sm text-soft">{l.note}</span>
            </span>{" "}
            <ArrowRightIcon aria-hidden="true" weight="bold" className="mt-1 size-4 shrink-0 text-primary-text motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
          </IntentLink>
        ))}
      </nav>{" "}
      {/* Signed in, the lines on the reader's own saved cases, each opening the green card line page on its line and
          date. Drawn in the browser after the page loads; nothing for anyone else. */}
      <OwnLineLinks className="mt-3 max-w-3xl" />{" "}
      <SkipTheWait from="bulletin" />{" "}
      {/* What the bulletin did comes first on a phone; when the next one comes out, the chart USCIS takes and the
          consulate pause follow it, each qualifying the dates just shown. */}
      <p className="mt-8 max-w-3xl text-lg leading-relaxed">
        {waiting
          ? `The ${monthLabel(next)} bulletin isn't out yet: State's page didn't list it when we last checked (${emailStamp(waiting.checkedAt)}).`
          : `The ${monthLabel(next)} bulletin usually comes out in ${dueIn}.`}{" "}
        <a href="#bulletin-release" className="link font-bold">
          When it comes out
        </a>
      </p>{" "}
      {release?.halfBy ? (
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          {`Half of past bulletins were out by the ${ordinal(release.halfBy)} of the month before${release.ninetyBy ? `, and nine in ten by the ${ordinal(release.ninetyBy)}` : ""}.`}
        </p>
      ) : null}{" "}
      <UscisChartNote charts={uscisCharts} className="mt-6" foldOnPhone />
      <ConsularPauseNote className="mt-6" />{" "}

      <SectionFold
        headingId="two-countries"
        foldOnWide
        headingClass="scroll-mt-24"
        title="Two countries of birth, side by side"
        line={twoCountriesLine}
      >
        <TwoCountries month={monthLabel(last.bulletinMonth)} rows={pickRows} />
      </SectionFold>{" "}

      <SectionFold
        headingId="earlier-bulletins"
        foldOnWide
        headingClass="scroll-mt-24"
        title={`What earlier ${monthName(targetMonth)} bulletins did, by category`}
        line={`${Math.max(...sections.flatMap((x) => x.rows.map((r) => r.moves.length)))} ${monthName(targetMonth)} bulletins, by category and country.`}
      >
      <MoreText gist={"One row per country: the newest cutoff, what this month did in past years, and the line ahead of it."} className="mt-3">
        <p className="max-w-3xl text-base leading-relaxed text-soft">
          Each row is one country. The cutoff is the newest final action date we hold. The moves are every {monthName(targetMonth)} bulletin in the archive, measured against its own September. A median is printed only when there were date-to-date moves to take it over. &ldquo;Ahead of the cutoff&rdquo; is {inventoryAsOf ?? "USCIS's inventory"}: pending adjustment applications with an earlier priority date than the cutoff, a floor because USCIS withholds small cells.
        </p>
      </MoreText>

      <EarlierMonthFolds
        sections={sections.map((s) => ({
          key: s.key,
          label: s.label,
          rows: s.rows.map((r) => ({ country: r.country, cutoff: r.cell?.latest ?? null, moves: r.moves, ahead: r.ahead })),
        }))}
        month={monthName(targetMonth)}
        newest={monthLabel(last.bulletinMonth)}
        showAhead
      />
      </SectionFold>{" "}

      <MoreText gist={"Bulletins are the State Department's. The line ahead is USCIS's monthly inventory."} className="mt-6">
        <p className="text-sm text-muted-foreground">
          Bulletin figures are the State Department&apos;s, one row per published bulletin since {monthLabel(series[0]!.bulletinMonth)}<KeepWhole>{". Inventory figures are USCIS's monthly pending I-485 counts. Every month-by-month cutoff, both charts, and the queue ahead of your own date are on"}</KeepWhole>{" "}
          <Link href="/tools/i485-queue-position" className="link">your place in the green card line</Link>.
        </p>
      </MoreText>

      {isFiscalStart ? (
        <div className="mt-8 bg-tint p-5 border-2 shadow-hard border-border">
          <p className="font-heading text-base font-bold">October is the fiscal-year start</p>{" "}
          <p className="mt-2 text-base leading-relaxed text-soft">
            October 1 opens a new year of employment numbers, plus family numbers unused last year, so October
            often reopens categories shut in August and September. The carry-over isn&apos;t published on the day,
            so this page prints no figure for it.
          </p>
        </div>
      ) : null}

      <SectionFold
        headingId="bulletin-release"
        foldOnWide
        headingClass="scroll-mt-24"
        title="When it comes out"
        line={release?.halfBy ? `Half of past bulletins were out by the ${ordinal(release.halfBy)} of the month before.` : `Expect ${monthLabel(next)} in ${dueIn}.`}
      >
      <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">
        Expect {monthLabel(next)} in {monthName(targetMonth === 1 ? 12 : targetMonth - 1)}.
      </p>{" "}
      <FinePrint summary="How the release days are known" className="mt-1">
        <p>
          The Department announces no date, so each bulletin&apos;s first capture by the Internet Archive marks the day it
          was out by.
        </p>
      </FinePrint>{" "}
      {release ? (
        <BulletinRelease
          rows={releaseByDay(BULLETIN_FIRST_CAPTURES)}
          summary={release}
          next={next}
          measured={BULLETIN_CAPTURES_MEASURED}
          checkedAt={waiting?.checkedAt}
        />
      ) : null}{" "}
      <p className="mt-4 max-w-3xl text-base leading-relaxed">
        How to read these days, and which chart USCIS names after the bulletin:{" "}
        <Link href="/guides/when-does-the-visa-bulletin-come-out" className="link font-bold">
          when the visa bulletin comes out
        </Link>
        .
      </p>
      </SectionFold>

      {/* The year's limits are reference, read once a year: they wait behind one line, the words still in the page. */}
      {spill ? (
        <ChapterFold
          summary={`The spillover for fiscal year ${spill.fiscalYear}`}
          hint={`The employment-based limit by category, ${formatInt(spill.employmentTotal)} worldwide`}
          className="mt-12"
        >
          <h2 className={SECTION_TITLE}>The spillover, as the Department set it</h2>{" "}
          <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">
            For fiscal year {spill.fiscalYear}, the State Department set the employment-based limit at{" "}
            {formatInt(spill.employmentTotal)} worldwide: the statutory {formatInt(spill.employmentBase)} plus{" "}
            {formatInt(spill.spillover)} family-sponsored numbers that went unused in fiscal year {spill.fiscalYear - 1}.
            {spill.estimated ? " The Department marks that sheet estimated, pending its official determination." : ""}
            {spill.perCountry !== null ? ` No single country can take more than ${formatInt(spill.perCountry)} of the employment total.` : ""}
          </p>{" "}
          <ScrollBox cue label="The spillover by category" className="mt-4 max-w-3xl">
            <table className="w-full sm:min-w-[28rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b-2 border-border">
                  <th scope="col" className="py-2 pr-3 font-bold">Category, fiscal year {spill.fiscalYear}{" "}</th>
                  <th scope="col" className="py-2 pr-3 text-right font-bold">Worldwide{" "}</th>
                  <th scope="col" className="py-2 text-right font-bold">Any one country{" "}</th>
                </tr>
              </thead>
              <tbody>
                {spill.rows.map((r) => (
                  <tr key={r.label} className={r.label.startsWith("All") ? "border-t-2 border-border font-bold" : "border-b border-border/40"}>
                    <td className="py-2 pr-3">{keepWhole(r.label)}{" "}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatInt(r.worldwide)}{" "}</td>
                    <td className="py-2 text-right tabular-nums">{r.foreignState === null ? "" : formatInt(r.foreignState)}{" "}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollBox>{" "}
          {usage ? (
            <MoreText gist={"Last year's use, counted from Table V of the Visa Office report."} className="mt-4">
              <p className="max-w-3xl text-base leading-relaxed text-soft">
                The year before is counted, with nothing estimated. In fiscal year {usage.fiscalYear}, {formatInt(usage.familyUsed)} family-sponsored
                and {formatInt(usage.employmentUsed)} employment-based numbers were used, by Table V of the Department&apos;s Report of the
                Visa Office {usage.fiscalYear}. The {formatInt(usage.familyUnused)} family numbers left unused against the{" "}
                {formatInt(usage.familyBase)} floor are what fell to the employment side for fiscal year {usage.fiscalYear + 1}.
              </p>
            </MoreText>
          ) : null}{" "}
          <MoreText gist={"Both come from the State Department's own PDFs, and neither is a forecast."} className="mt-3">
            <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
              Both figures are read from the Department&apos;s own PDFs, the{" "}
              <a href={spill.source} rel="noopener noreferrer" className="link">
                annual numerical limits
              </a>{" "}
              and the annual report, and nothing here is a forecast. The spillover for the fiscal year about to open isn&apos;t published on
              bulletin day. This page prints it when the Department posts its sheet, usually in the first weeks of the fiscal year.
            </p>
          </MoreText>
        </ChapterFold>
      ) : null}


      <PhonePart title="Every bulletin held" line={`${series.length} months, from ${monthLabel(series[0]!.bulletinMonth)}.`} className="mt-12 max-sm:mt-6">
        <div className="max-sm:[&>nav]:mt-4 max-sm:[&>nav>h2]:sr-only">
          <BulletinMonthStrip months={series.map((b) => b.bulletinMonth)} newest={last.bulletinMonth} />
        </div>
      </PhonePart>

      {/* `#bulletin-alert` is linked from the certified PERM alert, with the
          reader's priority date as `?pd=` (convex/lib/alertNextSteps.ts). */}
      <div id="bulletin-alert" className="mt-12 scroll-mt-24">
        <SearchParamsBoundary>
          <BulletinAlertFormFromUrl source="visa-bulletin" channels />
        </SearchParamsBoundary>
      </div>
      </PickedLineProvider>

      <div className="mt-12 max-sm:mt-3">
        <PhoneFold anchored row title={<h2 className={SECTION_TITLE}>FAQs</h2>}>
          <FaqList items={faqs} />
        </PhoneFold>
      </div>

      <div className="mt-8">
        <ShareButtons title={`${monthLabel(last.bulletinMonth)} visa bulletin`} url="/visa-bulletin" />
      </div>{" "}
      <StepBothSources here="/visa-bulletin" groups={["i485", "consular"]} foldOnPhone foldOnWide />{" "}
      <GuidesFor page="/visa-bulletin" skip={["how-the-visa-bulletin-works", "when-does-the-visa-bulletin-come-out"]} />{" "}
      <DataProvenance
        datasets={["visa-bulletin", "i485-inventory"]}
        limits="A past move doesn't say what the next bulletin will do, and a date that reaches yours isn't an approval."
        download={{ href: "/open-data/visa-bulletins.csv", label: "Download every bulletin cutoff (CSV)" }}
      />

      <ToolPageFooter
        guide={{ href: "/guides/how-the-visa-bulletin-works", label: "How the visa bulletin works" }}
        currentHref="/visa-bulletin"
        reading={[
          { href: `/visa-bulletin/${last.bulletinMonth}`, label: `The ${monthLabel(last.bulletinMonth)} bulletin, every cutoff`, note: "both charts, all nine categories, five countries, and what each cell did since the month before" },
          { href: "/tools/i485-queue-position", label: "Your place in the green card line", note: "the month-by-month cutoffs both tables above are summarised from, and the whole inventory ahead of your own priority date" },
          { href: "/visa-bulletin/family", label: "Family-sponsored cutoffs", note: "F1 to F4 by country, how far each moved, month by month" },
          { href: pdHref(), label: "People with your priority date", note: "how many who share your date reported filing the I-485, a work permit, an interview and a green card" },
          { href: "/diversity-visa", label: "Diversity visa lottery", note: "the pause, and visas issued" },
          { href: "/tools/green-card-timeline", label: "Green card timeline", note: "the whole road from PERM to adjustment, with the wait at each stage" },
        ]}
      />
    </div>
  );
}
