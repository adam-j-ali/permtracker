/**
 * Why visas are refused: State's yearly table of visa ineligibilities by ground, from the Report of
 * the Visa Office (scripts/ingest_visa_refusals.py, every year reconciled against State's own total
 * line). The reasons lead, a ring for each kind of visa, then which refusals get cleared, public charge by
 * year, the year's grounds, every ground of every year, and 221(g) and 214(b) across the years. Worldwide and yearly: State publishes no figure by consulate or month.
 *
 * Expired by /api/revalidate-consular when a year's table is stored.
 */

import type { Metadata } from "next";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import Link from "next/link";
import { AirplaneTiltIcon, IdentificationCardIcon } from "@phosphor-icons/react/ssr";

import { ConsularPauseNote } from "@/components/consular/ConsularPauseNote";
import { BarRows, type BarRow } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { RingChart, RingFigure } from "@/components/data/RingChart";
import { FinePrint } from "@/components/data/FinePrint";
import type { Column } from "@/components/numbers/ColumnChart";
import { ColumnChartClient } from "@/components/numbers/ColumnChartClient";
import { RefusalYearTable } from "@/components/refusals/RefusalYearTable";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { refusalSummary, refusalsByCode, refusalsYear } from "@/lib/db/visaRefusals";
import { formatInt } from "@/lib/format";
import { countMoved } from "@/lib/quarterReport";
import { openGraphBase } from "@/lib/openGraphBase";
import { onlyName, searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import {
  INTENT_TO_RETURN,
  MISSING_DOCUMENTS,
  PUBLIC_CHARGE,
  TRACKED_CODES,
  TRACKED_WORDS,
  VISA_KINDS,
  extremes,
  fyLabel,
  plainGround,
  reasonParts,
  series,
  topGrounds,
  type RefusalField,
  type RefusalRow,
} from "@/lib/visaRefusals";
import { keepWhole } from "@/components/ui/keep-whole";
import { CARD_TITLE, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { inHundred } from "@/lib/updateFigures";
import { shareMark } from "@/components/ui/share-mark";
import { PhonePart } from "@/components/ui/phone-part";
import { PagePicture } from "@/components/ui/page-picture";
import { ListPages } from "@/components/ui/list-pages";

export const revalidate = 86400;

const TITLE = "Why Visas Are Refused, and Which Get Cleared";
const DESCRIPTION =
  "The reasons US visas are refused, and how many refusals get cleared: 214(b), 221(g), public charge and every other ground, as State counts them.";
const PATH = "/visa-refusals";
const STATE_REPORTS = "https://travel.state.gov/content/travel/en/legal/visa-law0/visa-statistics/annual-reports.html";

// The page's social card is still to be drawn (scripts/page-cards.json has its entry); until its JPEG
// exists the site's own card stands in, and withSocialCard(..., "visa-refusals") wires it once it does.
export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
};

/** One column a year of one field; the newest year in lime. A year without the ground is a gap. */
function yearColumns(points: readonly RefusalRow[], years: readonly number[], field: RefusalField, what: string, names: readonly RefusalRow[]): Column[] {
  const byYear = new Map(points.map((p) => [p.fy, p]));
  const newest = years.at(-1);
  return years.map((fy) => {
    const p = byYear.get(fy);
    const v = p?.[field] ?? null;
    if (v === null) return { key: String(fy), value: 0, gap: true, label: fyLabel(fy), tip: `${fyLabel(fy)}\nNot in State's table` };
    return {
      key: String(fy),
      value: v,
      now: fy === newest,
      label: fyLabel(fy),
      href: p ? groundHref(p, names) : undefined,
      tip: `${fyLabel(fy)}\n${formatInt(v)} ${what}${p && field === "ivFound" && p.ivOvercome !== null ? `\n${formatInt(p.ivOvercome)} overcome` : ""}${
        p && field === "nivFound" && p.nivOvercome !== null ? `\n${formatInt(p.nivOvercome)} overcome` : ""
      }`,
    };
  });
}

/** The search's counts for one ground in one year, where its code and words bring back it alone. */
function groundHref(r: RefusalRow, rows: readonly RefusalRow[]): string | undefined {
  const name = `${r.code} ${r.ground}`;
  if (!searchOn() || !onlyName(name, rows.map((o) => `${o.code} ${o.ground}`))) return undefined;
  return searchRows("visa-refusals", { fy: String(r.fy), code: r.code, ground: r.ground });
}

function groundRows(
  rows: readonly RefusalRow[],
  found: RefusalField,
  overcome: RefusalField,
  tone: BarRow["tone"],
  href?: typeof groundHref,
): BarRow[] {
  return topGrounds(rows, found, 10).map((r) => ({
    key: String(r.line),
    href: href?.(r, rows),
    label: (
      <>
        <span className="font-mono text-sm font-bold">{r.code}</span> {r.ground}
      </>
    ),
    sub: r[overcome] === null ? undefined : `${formatInt(r[overcome]!)} overcome`,
    value: r[found],
    text: formatInt(r[found]!),
    tone,
  }));
}

/** A ground's highest and lowest years and its newest, stated as State counted them. */
function trendWords(points: readonly RefusalRow[], field: RefusalField): string | null {
  const e = extremes(points, field);
  if (!e || points.length < 3) return null;
  return `Most findings: ${formatInt(e.high[field]!)} in ${fyLabel(e.high.fy)}. Fewest: ${formatInt(e.low[field]!)} in ${fyLabel(e.low.fy)}. ${fyLabel(e.newest.fy)}: ${formatInt(e.newest[field]!)}.`;
}

/** 214(b) is a no and 221(g) a not yet; everything else together takes a colour that means neither. */
const REASON_COLOR: Record<string, string> = { [INTENT_TO_RETURN]: "var(--chart-blue)", [MISSING_DOCUMENTS]: "var(--chart-yellow)" };

/** The page's answer: the leading reason of each kind of visa, said as "most" only where it is more than half. */
function reasonAnswer(year: readonly RefusalRow[]): string {
  const [temporary, immigrant] = VISA_KINDS.map((k) => {
    const parts = reasonParts(year, k.found);
    const top = parts[0];
    return top && top.value * 2 > parts.reduce((sum, p) => sum + p.value, 0) ? top.key : null;
  });
  if (temporary === INTENT_TO_RETURN && immigrant === MISSING_DOCUMENTS) {
    return "Most refusals of visitor, student and work visas are 214(b): not shown to qualify. Most for green cards abroad are for something missing.";
  }
  return "State counts every visa refusal by its reason in the law, and how many are cleared.";
}

/** The reasons with the most findings of either kind, each with how many were cleared for every 100 found. */
function clearedRows(year: readonly RefusalRow[]): BarRow[] {
  return VISA_KINDS.flatMap((kind) =>
    topGrounds(year, kind.found, year.length)
      .filter((r) => r[kind.overcome] !== null)
      .slice(0, 3)
      .map((r) => {
        const share = r[kind.overcome]! / r[kind.found]!;
        return {
          key: `${kind.key}-${r.line}`,
          label: plainGround(r),
          sub: `${kind.title}: ${formatInt(r[kind.found]!)} refused, ${formatInt(r[kind.overcome]!)} cleared`,
          value: Math.min(1, share),
          text: inHundred(Math.min(1, share)),
          tone: "green" as const,
          sort: share,
        };
      }),
  )
    .sort((a, b) => b.sort - a.sort)
    .map(({ sort: _sort, ...row }) => row);
}

export default async function VisaRefusalsPage() {
  const summary = await refusalSummary();
  const newest = summary?.newest ?? null;
  if (!summary || newest === null) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
        <div className="pt-10 sm:pt-12" />
        <PagePicture name="stamp" />{" "}
        <h1 className={PAGE_TITLE}>Why visas are refused</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          State&apos;s yearly refusal tables aren&apos;t loaded yet. They&apos;re in{" "}
          <a href={STATE_REPORTS} className="link" target="_blank" rel="noopener noreferrer">
            the Report of the Visa Office
          </a>
          .
        </p>
      </div>
    );
  }
  const [year, tracked] = await Promise.all([refusalsYear(newest), refusalsByCode(TRACKED_CODES)]);
  const years = summary.years;
  const pc = series(tracked, PUBLIC_CHARGE);
  const g221 = series(tracked, MISSING_DOCUMENTS);
  const b214 = series(tracked, INTENT_TO_RETURN);
  const pcNow = pc.find((p) => p.fy === newest);
  // Each public charge count against the fiscal year before it, where State's table for that year has the ground.
  const pcBefore = pc.find((p) => p.fy === newest - 1);
  const against = (now: number | null | undefined, before: number | null | undefined) =>
    now == null || before == null ? undefined : countMoved(now, before, fyLabel(newest - 1));
  const g221Now = g221.find((p) => p.fy === newest);
  const totals = summary.totals[String(newest)] ?? null;
  const source = summary.sources[String(newest)] ?? STATE_REPORTS;
  const ivRows = groundRows(year, "ivFound", "ivOvercome", "primary");
  const nivRows = groundRows(year, "nivFound", "nivOvercome", "blue", groundHref);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <header>
        <PagePicture name="stamp" />{" "}
        <h1 className={PAGE_TITLE}>Why visas are refused</h1>{" "}
        <p className="mt-4 max-w-3xl text-lg leading-relaxed" data-answer="">
          {keepWhole(reasonAnswer(year))}
        </p>{" "}
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">
          The State Department&apos;s worldwide count for {fyLabel(newest)} (October {newest - 1} to September {newest}), the
          newest it has published.
        </p>
      </header>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        {VISA_KINDS.map((kind) => {
          const parts = reasonParts(year, kind.found);
          const total = parts.reduce((sum, p) => sum + p.value, 0);
          return (
            <section key={kind.key} aria-labelledby={`reasons-${kind.key}`} className="border-2 border-foreground bg-card p-5 sm:p-6">
              <h2 id={`reasons-${kind.key}`} className={CARD_TITLE}>
                {kind.title}
              </h2>{" "}
              <RingChart
                className="mt-5"
                label={`${kind.title}: findings by reason, ${fyLabel(newest)}`}
                shares
                parts={parts.map((p) => ({ ...p, color: REASON_COLOR[p.key] ?? "var(--chart-orange)" }))}
              >
                <RingFigure figure={shareMark(parts[0]!.value, total)} words={parts[0]!.key} />
              </RingChart>
            </section>
          );
        })}
      </div>{" "}
      <p className="mt-6 max-w-3xl text-lg leading-relaxed">
        <strong>Refused yourself?</strong> Your letter names the section. For 221(g), see{" "}
        <Link href="/221g-administrative-processing" className="link">
          what the officer still needs and how long it takes
        </Link>
        . For any other, see{" "}
        <Link href="/guides/visa-refusal-codes" className="link">
          what each code lets you do
        </Link>
        .
      </p>{" "}
      <section className="mt-12 max-w-3xl" aria-labelledby="cleared">
        <h2 id="cleared" className={SECTION_TITLE}>
          Which refusals get cleared
        </h2>{" "}
        <p className="mt-2 text-base leading-relaxed text-muted-foreground">
          Cleared in {fyLabel(newest)}, for every 100 refused on that ground that year.
        </p>{" "}
        <BarRows className="mt-5" label={`Refusals cleared for every 100, ${fyLabel(newest)}`} max={1} rows={clearedRows(year)} />{" "}
        <p className="mt-4 text-base leading-relaxed">
          A 221(g) is cleared when the missing paper arrives or the check ends. After a 214(b), people apply again instead.
        </p>
      </section>{" "}
      <StageClosingBox stage="consular" source="visa-refusals" className="mt-10 max-w-5xl" />{" "}
      <ConsularPauseNote className="mt-6 max-w-4xl" />{" "}

      <section className="mt-12" aria-labelledby="public-charge">
        <h2 id="public-charge" className={SECTION_TITLE}>
          Public charge, year by year
        </h2>{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
          Section 212(a)(4): {keepWhole(TRACKED_WORDS[PUBLIC_CHARGE].what)}. {trendWords(pc, "ivFound") ?? ""}
        </p>
        <FigureRow className="mt-5">
          <Figure kind="official"
            label={`Immigrant visas, ${fyLabel(newest)}`}
            icon={<IdentificationCardIcon weight="bold" className="text-primary-text" />}
            value={pcNow?.ivFound === null || !pcNow ? "N/A" : formatInt(pcNow.ivFound)}
            trend={against(pcNow?.ivFound, pcBefore?.ivFound)}
            note={pcNow?.ivOvercome !== null && pcNow ? `found ineligible, with ${formatInt(pcNow.ivOvercome)} findings overcome` : "found ineligible"}
          />{" "}
          <Figure kind="official"
            label={`Nonimmigrant visas, ${fyLabel(newest)}`}
            icon={<AirplaneTiltIcon weight="bold" className="text-primary-text" />}
            value={pcNow?.nivFound === null || !pcNow ? "N/A" : formatInt(pcNow.nivFound)}
            trend={against(pcNow?.nivFound, pcBefore?.nivFound)}
            note={pcNow?.nivOvercome !== null && pcNow ? `found ineligible, with ${formatInt(pcNow.nivOvercome)} overcome` : "found ineligible"}
          />
        </FigureRow>{" "}
        {pc.length ? (
          <FigurePlate
            title="Immigrant visa applications found ineligible as a likely public charge"
            subject={`${fyLabel(years[0]!)} to ${fyLabel(newest)}, worldwide`}
            caption="Each column is one fiscal year (October to September). The newest is lime. A finding can be overcome in a later year, so a year's overcome count can pass its findings."
            source="U.S. Department of State, Report of the Visa Office, ineligibilities by ground"
            className="mt-6"
          >
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 [&>*]:min-w-0">
              <div>
                <p className="font-heading text-lg font-bold">Found ineligible</p>{" "}
                <ColumnChartClient
                  columns={yearColumns(pc, years, "ivFound", "found ineligible", year)}
                  label="Public charge findings on immigrant visa applications, by fiscal year"
                  first={fyLabel(years[0]!)}
                  last={fyLabel(newest)}
                  unit="findings"
                  className="mt-3"
                  gapKey="Not in State's table"
                />
              </div>{" "}
              <div>
                <p className="font-heading text-lg font-bold">Overcome</p>{" "}
                <ColumnChartClient
                  columns={yearColumns(pc, years, "ivOvercome", "overcome", year)}
                  label="Public charge findings on immigrant visa applications overcome, by fiscal year"
                  first={fyLabel(years[0]!)}
                  last={fyLabel(newest)}
                  unit="overcome"
                  className="mt-3"
                  gapKey="Not in State's table"
                />
              </div>
            </div>
          </FigurePlate>
        ) : null}
      </section>

      <section className="mt-12" aria-labelledby="the-grounds">
        <h2 id="the-grounds" className={SECTION_TITLE}>
          The grounds in {fyLabel(newest)}
        </h2>{" "}
        <p className="mt-2 max-w-3xl text-base text-muted-foreground">
          The ten grounds with the most findings, for immigrant visas (green cards issued abroad) and for nonimmigrant visas
          apart.
        </p>
        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-2 [&>*]:min-w-0">
          <div>
            <h3 className="font-heading text-lg font-bold">Immigrant visas</h3>{" "}
            <BarRows id="iv-grounds" className="mt-3" label={`Immigrant visa findings by ground, ${fyLabel(newest)}`} rows={ivRows} />{" "}
            <ListPages listId="iv-grounds" total={ivRows.length} perPage={ivRows.length} phonePerPage={5} paramKey="iv" noun="grounds" />
          </div>{" "}
          <div>
            <h3 className="font-heading text-lg font-bold">Nonimmigrant visas</h3>{" "}
            <BarRows id="niv-grounds" className="mt-3" label={`Nonimmigrant visa findings by ground, ${fyLabel(newest)}`} rows={nivRows} />{" "}
            <ListPages listId="niv-grounds" total={nivRows.length} perPage={nivRows.length} phonePerPage={5} paramKey="niv" noun="grounds" />
          </div>
        </div>
      </section>

      <PhonePart title="Every ground, every year" line={`All ${year.length} grounds in ${fyLabel(newest)}, sortable, back to ${fyLabel(years[0]!)}.`} className="mt-12 sm:mt-0">
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
          <section className="mt-12" aria-labelledby="every-ground">
            <h2 id="every-ground" className={SECTION_TITLE}>
              Every ground, every year
            </h2>{" "}
            <p className="mt-2 max-w-3xl text-base text-muted-foreground">
              Pick a fiscal year. Sort by any column. N/A is State&apos;s dash: the ground can&apos;t apply to that kind of visa.
            </p>
            <div className="mt-5">
              <RefusalYearTable
                years={years}
                initial={{ fy: newest, grounds: year, totals, knownGaps: summary.knownGaps[String(newest)] ?? [] }}
              />
            </div>
          </section>
        </div>
      </PhonePart>

      <PhonePart title="221(g) and 214(b), year by year" line={g221Now && g221Now.nivFound !== null ? `221(g): ${formatInt(g221Now.nivFound)} nonimmigrant findings in ${fyLabel(newest)}.` : "Nonimmigrant findings under each, by year."} row className="sm:mt-0">
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
          <section className="mt-12" aria-labelledby="g221-b214">
            <h2 id="g221-b214" className={SECTION_TITLE}>
              221(g) and 214(b), year by year
            </h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
              221(g): {keepWhole(TRACKED_WORDS[MISSING_DOCUMENTS].what)}. 214(b): {keepWhole(TRACKED_WORDS[INTENT_TO_RETURN].what)}.
              {g221Now && g221Now.ivFound !== null ? ` In ${fyLabel(newest)}, 221(g) also held up ${formatInt(g221Now.ivFound)} immigrant visa applications.` : ""}
            </p>
            <FigurePlate
              title="Nonimmigrant visa applications found ineligible under 214(b) and 221(g)"
              subject={`${fyLabel(years[0]!)} to ${fyLabel(newest)}, worldwide`}
              caption="Each column is one fiscal year, and the newest is lime. Fiscal 2020 and 2021 fall in the months State's own note on those tables describes, when posts had suspended routine visa services for COVID-19."
              source="U.S. Department of State, Report of the Visa Office, ineligibilities by ground"
              className="mt-6"
            >
              <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 [&>*]:min-w-0">
                <div>
                  <p className="font-heading text-lg font-bold">214(b)</p>{" "}
                  <ColumnChartClient
                    columns={yearColumns(b214, years, "nivFound", "found ineligible under 214(b)", year)}
                    label="214(b) findings on nonimmigrant visa applications, by fiscal year"
                    first={fyLabel(years[0]!)}
                    last={fyLabel(newest)}
                    unit="findings"
                    className="mt-3"
                    gapKey="Not in State's table"
                  />
                </div>{" "}
                <div>
                  <p className="font-heading text-lg font-bold">221(g)</p>{" "}
                  <ColumnChartClient
                    columns={yearColumns(g221, years, "nivFound", "found ineligible under 221(g)", year)}
                    label="221(g) findings on nonimmigrant visa applications, by fiscal year"
                    first={fyLabel(years[0]!)}
                    last={fyLabel(newest)}
                    unit="findings"
                    className="mt-3"
                    gapKey="Not in State's table"
                  />
                </div>
              </div>
            </FigurePlate>
          </section>
        </div>
      </PhonePart>

      <FinePrint summary="How to read State's table" className="mt-10">
        <ul className="max-w-3xl list-disc space-y-2 pl-5 text-base leading-relaxed">
          <li>Worldwide and by fiscal year only. State publishes these counts for no consulate and no month.</li>{" "}
          <li>
            A finding counts applications found ineligible on a ground. One application can be refused on more than one
            ground, so the grounds add up to more than the applications refused (State&apos;s footnote 1).
          </li>{" "}
          <li>
            A refusal can be overcome in a later fiscal year by evidence the ground doesn&apos;t apply, a waiver or other
            relief. Each action counts in the year it happened. So a year&apos;s overcome figure can pass its findings
            (State&apos;s footnote 2).
          </li>{" "}
          <li>N/A is State&apos;s dash: that ground can&apos;t apply to that kind of visa. It isn&apos;t a zero.</li>{" "}
          <li>
            Every year&apos;s grounds are checked against State&apos;s own total line before they&apos;re shown.
            {Object.values(summary.knownGaps).flat().map((g) => ` ${g.why}`).join("")}
          </li>{" "}
          <li>
            The table moved from Table XX (to fiscal 2019) to Table XIX (from fiscal 2020) in State&apos;s report. It&apos;s
            the same table, read by its title.
          </li>
        </ul>
      </FinePrint>

      <p className="mt-6 text-sm text-muted-foreground">
        Source:{" "}
        <a href={source} className="link" target="_blank" rel="noopener noreferrer">
          U.S. Department of State, Report of the Visa Office, {fyLabel(newest)}: Immigrant and Nonimmigrant Visa
          Ineligibilities by Grounds for Refusal
        </a>
        , and the same table for each year back to {fyLabel(years[0]!)}.
      </p>
      <ToolPageFooter
        currentHref={PATH}
        reading={[
          { href: "/guides/visa-refusal-codes", label: "What each refusal code means", note: "which can be overcome, and how long a bar lasts" },
          { href: "/consular-posts", label: "Every consulate", note: "where each post stands, and the visas it issued" },
          { href: "/guides/immigrant-visa-interview-pause", label: "The interview pause, explained", note: "the public charge training behind it" },
          { href: "/ceac-visa-status", label: "CEAC visa status", note: "why State's page says refused while a case is still open" },
          { href: "/visa-wait-times", label: "Visa interview waits", note: "the next appointment at each consulate" },
        ]}
      />
      <DataProvenance datasets={["visa-refusals"]} />
    </div>
  );
}
