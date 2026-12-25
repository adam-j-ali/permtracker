/**
 * The open datasets: the visa bulletin archive and DOL's processing-times
 * readings, as CSV and JSON under CC BY-NC 4.0 (news, research and teaching
 * allowed in any publication; other commercial use by permission).
 *
 * Every figure here (counts, spans, the preview rows) is read from the same
 * tables the files are built from, so the page can't describe a file that
 * isn't there. The column guides and the licence's scope are folded: the page
 * leads with the files.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { DownloadSimpleIcon, FileCsvIcon, BracketsCurlyIcon } from "@phosphor-icons/react/ssr";

import { CopyButton } from "@/components/badges/BadgeCatalogue";
import { sourceDate } from "@/components/data/DataProvenance";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { SITE_URL } from "@/lib/constants/site";
import { datasetKind, datasetLabel } from "@/lib/datasetCoverage";
import { getFreshness, type DatasetFreshness } from "@/lib/db/publicData";
import { pageName } from "@/lib/siteMap";
import { softFail } from "@/lib/softRead";
import type { SourceKind } from "@/lib/sourceKind";
import { SOURCE_VIEWS } from "@/lib/sourceView";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { getDatasetSchema } from "@/lib/structuredData";
import {
  CITABLE_FIGURES,
  OPEN_DATA_CREDIT,
  OPEN_DATA_DOIS,
  OPEN_DATA_EXTRA,
  OPEN_DATA_LICENSE,
  OPEN_DATA_NC_FROM,
  OPEN_DATA_PATHS,
  bulletinRows,
  openDataCreditHtml,
  dolRows,
  type BulletinRow,
  type DolRow,
} from "@/lib/openData";
import { getProcessingTimesArchive, getVisaBulletinsArchive } from "@/lib/db/openData";
import { buttonVariants } from "@/components/ui/button";
import { ScrollBox } from "@/components/ui/scroll-box";
import { longDate, MONTH_ABBR, shortDate } from "@convex/lib/months";
import { keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { formatInt } from "@/lib/format";
import { FoldCaret } from "@/components/data/Fold";
import { PagePicture } from "@/components/ui/page-picture";
import { BoldPicture } from "@/components/ui/bold-picture";
import { ListPages } from "@/components/ui/list-pages";
import type { BoldPictureName } from "@/lib/boldPictures";

const TITLE = "Open Data: Visa Bulletin and DOL History";
const DESCRIPTION =
  "Visa bulletin cutoffs and DOL processing times as CSV and JSON, free for non-commercial reuse with credit, plus agency figures and reports to quote.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: "/open-data" },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/open-data" },
  },
  "open-data",
);

// A day, and expired early by /api/revalidate-bulletin and /api/revalidate-dol
// the day either source moves.
export const revalidate = 86400;

function monthLabel(ym: string | undefined): string {
  if (!ym) return "";
  const [y, m] = ym.split("-");
  return `${MONTH_ABBR[Number(m) - 1] ?? ""} ${y}`;
}
function dayLabel(iso: string | undefined): string {
  return shortDate(iso) ?? "";
}

/** Each kind of source by the name the sources switch gives it, so a figure's kind reads the same everywhere. */
const KIND_NAME = Object.fromEntries(SOURCE_VIEWS.flatMap((v) => (v.kind ? [[v.kind, v.label]] : []))) as Record<SourceKind, string>;

/** Calendar months between the first and last held that aren't held. */
function missingMonths(held: string[]): number {
  if (held.length < 2) return 0;
  const sorted = [...held].sort();
  const toIndex = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;
  const span = toIndex(sorted[sorted.length - 1]!) - toIndex(sorted[0]!) + 1;
  return span - new Set(sorted).size;
}

/** The small picture beside each figure to quote: the one for the page it's on. */
const FIGURE_PICTURE: Record<string, BoldPictureName> = {
  "/uscis-receipt-blocks": "crate",
  "/uscis-processing-times": "wait",
  "/i485-by-field-office": "card",
  "/i140-awaiting-visa": "queue",
  "/uscis-processing-times/i-130": "queue",
  "/visa-bulletin/family": "date",
  "/uscis-rfe-rates": "email",
  "/daca": "month",
  "/tps": "compass",
  "/uscis-processing-times/i-526e": "coins",
  "/tools/i485-queue-position": "queue",
  "/green-card-timelines": "after",
};

const BULLETIN_FIELDS: Array<[keyof BulletinRow, string]> = [
  ["bulletin_month", "The bulletin's own month, YYYY-MM."],
  ["preference", "employment or family."],
  ["chart", "final_action or dates_for_filing."],
  ["category", "As the bulletin names it: EB1, EB2, EB3, F2A and so on."],
  ["country", "worldwide, china, india, mexico or philippines."],
  ["as_printed", "The cell exactly as State printed it: a date like 15JAN13, C or U."],
  ["cutoff_date", "The printed date as YYYY-MM-DD, blank for C and U."],
  ["status", "date, current (C: open to every priority date) or unavailable (U: shut to all)."],
];

const DOL_FIELDS: Array<[keyof DolRow, string]> = [
  ["as_of", "DOL's own as-of date for that reading, YYYY-MM-DD."],
  ["table", "perm_queue, perm_average_days, pwd_queue_oews, pwd_queue_non_oews or pwd_perm_backlog."],
  ["row", "The queue, determination or program DOL names on that line."],
  ["month", "The month DOL printed, as YYYY-MM. It's blank where DOL printed --, and on an average over a window."],
  ["calendar_days", "Average days to a determination (perm_average_days only)."],
  ["remaining_requests", "Wage requests still pending from that month (pwd_perm_backlog only)."],
  ["period", "The window an average covers, as DOL prints it (Last 30 Days); DOL's page since October 31, 2026."],
];

export default async function OpenDataPage() {
  // No fallback to empty lists: a page saying "0 bulletins" would describe
  // files that aren't empty. A failed read reaches the error screen, and a
  // failed regeneration keeps the last good page.
  const [bulletins, readings, freshness] = await Promise.all([
    getVisaBulletinsArchive(),
    getProcessingTimesArchive(),
    // The dates on the figures to quote; a failed read leaves each without its date line, never the list.
    getFreshness().catch(softFail<Record<string, DatasetFreshness>>("open-data/page.getFreshness", {})),
  ]);
  const bRows = bulletinRows(bulletins);
  const dRows = dolRows(readings);

  const firstBulletin = bulletins[0]?.bulletinMonth;
  const lastBulletin = bulletins[bulletins.length - 1]?.bulletinMonth;
  const missingBulletins = missingMonths(bulletins.map((b) => b.bulletinMonth));
  const asOfs = readings.map((r) => r.permAsOf).sort();
  const firstReading = asOfs[0];
  const lastReading = asOfs[asOfs.length - 1];

  // The newest bulletin's EB-2 and EB-3 final action cells: the rows people open
  // this file for, and proof the preview is the file, not a mock-up.
  const bPreview = bRows
    .filter((r) => r.bulletin_month === lastBulletin && r.chart === "final_action" && /^EB[23]$/.test(r.category))
    .slice(0, 5);
  const dPreview = dRows.filter((r) => r.as_of === lastReading && r.table !== "pwd_perm_backlog").slice(0, 5);

  const catalog = { name: "PERM Tracker open data", url: `${SITE_URL}/open-data` };
  const schemas = [
    getDatasetSchema(SITE_URL, {
      name: "Visa bulletin cutoff history",
      description:
        "Every employment and family cutoff date the State Department printed in its monthly visa bulletin, final action and dates for filing, by category and country.",
      url: `${SITE_URL}/open-data`,
      isBasedOn: "https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin.html",
      license: OPEN_DATA_LICENSE.url,
      catalog,
      ...(firstBulletin && lastBulletin ? { temporalCoverage: `${firstBulletin}/${lastBulletin}` } : {}),
      distribution: [
        { encodingFormat: "text/csv", contentUrl: `${SITE_URL}${OPEN_DATA_PATHS.bulletinCsv}` },
        { encodingFormat: "application/json", contentUrl: `${SITE_URL}${OPEN_DATA_PATHS.bulletinJson}` },
      ],
      keywords: ["visa bulletin", "priority date", "cutoff date", "green card", "EB-2", "EB-3"],
    }),
    getDatasetSchema(SITE_URL, {
      name: "DOL processing times history",
      description:
        "Every reading of the Department of Labor's PERM and prevailing wage processing-times page: our own since August 20, 2026, and the earlier ones from the Internet Archive's copies of the page, each naming its copy. The month each queue was working, average days to a determination, and the wage-request backlog.",
      url: `${SITE_URL}/open-data`,
      isBasedOn: "https://flag.dol.gov/processingtimes",
      license: OPEN_DATA_LICENSE.url,
      catalog,
      ...(firstReading && lastReading ? { temporalCoverage: `${firstReading}/${lastReading}`, dateModified: lastReading } : {}),
      distribution: [
        { encodingFormat: "text/csv", contentUrl: `${SITE_URL}${OPEN_DATA_PATHS.dolCsv}` },
        { encodingFormat: "application/json", contentUrl: `${SITE_URL}${OPEN_DATA_PATHS.dolJson}` },
      ],
      keywords: ["PERM processing times", "prevailing wage", "DOL", "analyst review"],
    }),
  ];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      {schemas.map((s) => (
        <JsonLdScript key={s.name} schema={s} />
      ))}
      <header className="pt-10 sm:pt-12">
        <PagePicture name="crate" />{" "}
        <h1 className={PAGE_TITLE}>Open data</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-soft">
          Histories the agencies don&rsquo;t keep in one place: files to reuse with credit, copies with a DOI to cite, and
          figures to quote.
        </p>
      </header>

      <div className="mt-10 grid grid-cols-1 gap-8 [&>*]:min-w-0 lg:grid-cols-2">
        <DatasetPanel
          title="Visa bulletin cutoffs"
          caption="The newest bulletin's first EB-2 and EB-3 rows, as they appear in the file"
          summary={`Every cell of every bulletin we hold: employment and family, final action and dates for filing.${
            missingBulletins > 0
              ? ` ${missingBulletins} months in that span are missing, where State's older pages don't parse or its index doesn't link them.`
              : ""
          }`}
          stats={[
            ["Covers", firstBulletin && lastBulletin ? `${monthLabel(firstBulletin)} to ${monthLabel(lastBulletin)}` : "Unavailable"],
            ["Bulletins", formatInt(bulletins.length)],
            ["Rows", formatInt(bRows.length)],
          ]}
          source={{ label: "State Department visa bulletin", href: "https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin.html" }}
          columns={["bulletin_month", "category", "country", "as_printed", "status"]}
          preview={bPreview}
          files={{ csv: OPEN_DATA_PATHS.bulletinCsv, json: OPEN_DATA_PATHS.bulletinJson }}
          fields={BULLETIN_FIELDS}
        />{" "}
        <DatasetPanel
          title="DOL processing times"
          caption="The newest DOL reading's first rows, as they appear in the file"
          summary="Every reading of DOL's processing-times page: ours since August 20, 2026, and the earlier ones from the Internet Archive's copies, each naming its copy. DOL overwrites the page, so earlier readings exist only where someone kept them."
          stats={[
            ["Covers", firstReading && lastReading ? `${dayLabel(firstReading)} to ${dayLabel(lastReading)}` : "Unavailable"],
            ["Readings", formatInt(readings.length)],
            ["Rows", formatInt(dRows.length)],
          ]}
          source={{ label: "DOL FLAG processing times", href: "https://flag.dol.gov/processingtimes" }}
          columns={["as_of", "table", "row", "month"]}
          preview={dPreview}
          files={{ csv: OPEN_DATA_PATHS.dolCsv, json: OPEN_DATA_PATHS.dolJson }}
          fields={DOL_FIELDS}
        />
      </div>{" "}

      <section id="doi" aria-labelledby="doi-title" className="mt-12 scroll-mt-24">
        <h2 id="doi-title" className="font-heading text-2xl font-bold">
          Cite a fixed copy
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
          Five snapshots from December 14, 2026, each kept on Zenodo with a DOI, so a paper or an article can cite the exact
          copy it used. Same licence as the files above.
        </p>{" "}
        <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
          {OPEN_DATA_DOIS.map((d) => (
            <li key={d.doi} className="border-2 border-border bg-card p-4">
              <p className="flex items-start gap-3 font-heading text-lg font-bold">
                <FileCsvIcon className="size-8 shrink-0" weight="duotone" aria-hidden="true" />
                <span>{keepWhole(d.title)}</span>
              </p>{" "}
              <a
                href={`https://doi.org/${d.doi}`}
                className="link mt-1 inline-flex min-h-11 items-center break-all font-mono font-bold"
                rel="noopener noreferrer"
                target="_blank"
              >
                {`doi:${d.doi}`}
              </a>{" "}
              <Contents>{keepWhole(d.what)}</Contents>
            </li>
          ))}
        </ul>
      </section>{" "}

      <section id="figures" aria-labelledby="figures-title" className="mt-12 scroll-mt-24">
        <h2 id="figures-title" className="font-heading text-2xl font-bold">
          Agency figures and people&rsquo;s reports
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
          These aren&rsquo;t files. Each is a set of totals on its own page, with the date it runs to, and you can quote
          any of them with credit and a link to that page. None of them holds a receipt number or one person&rsquo;s case.
        </p>{" "}
        <ul id="figure-list" className="mt-6 grid scroll-mt-24 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
          {CITABLE_FIGURES.map((f) => {
            const r = freshness[f.dataset];
            const date = r ? sourceDate(r) : null;
            const kind = datasetKind(f.dataset);
            return (
              <li key={f.dataset} className="flex flex-col border-2 border-border bg-card p-4">
                <div className="flex items-start gap-3">
                  <BoldPicture name={FIGURE_PICTURE[f.href] ?? "stamp"} framed className="w-12 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="font-heading text-lg font-bold leading-tight">{keepWhole(datasetLabel(f.dataset))}</h3>{" "}
                    <p className="mt-1 text-sm font-semibold text-muted-foreground">{KIND_NAME[kind ?? "official"]}</p>{" "}
                    {date ? <p className="text-sm font-semibold tabular-nums">{`${date}.`}</p> : null}
                  </div>
                </div>{" "}
                <Link href={f.href} className="link mt-auto inline-flex min-h-11 items-center pt-2 font-bold">
                  {keepWhole(pageName(f.href) ?? f.href)}
                </Link>{" "}
                <Contents>{keepWhole(f.what)}</Contents>
              </li>
            );
          })}
        </ul>{" "}
        <ListPages listId="figure-list" total={CITABLE_FIGURES.length} perPage={CITABLE_FIGURES.length} phonePerPage={6} paramKey="figures" noun="figures" />
      </section>{" "}

      <section id="credit" className="mt-12 scroll-mt-24 border-3 shadow-hard p-5 sm:p-6 bg-card border-border">
        <h2 className="font-heading text-2xl font-bold">Credit</h2>{" "}
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
          Free to copy, change and publish for non-commercial use under{" "}
          <a href={OPEN_DATA_LICENSE.url} className="link" rel="license">
            {keepWhole(OPEN_DATA_LICENSE.short)}
          </a>
          . {OPEN_DATA_EXTRA.allowed} {OPEN_DATA_EXTRA.ask} Credit them like this:
        </p>{" "}
        <p className="mt-4 bg-tint px-4 py-3 tabular-nums text-sm break-words border-2 border-border">
          Source: {OPEN_DATA_CREDIT}, from U.S. Department of State and Department of Labor records. {keepWhole(OPEN_DATA_LICENSE.short)}.
        </p>{" "}
        <p className="mt-4 text-base text-soft">On a web page, with the link:</p>{" "}
        <div className="mt-2 flex flex-wrap items-start gap-3">
          <code className="block min-w-0 flex-1 break-all bg-tint px-4 py-3 font-mono text-sm border-2 border-border">
            {openDataCreditHtml(SITE_URL)}
          </code>{" "}
          <CopyButton text={openDataCreditHtml(SITE_URL)} />
        </div>{" "}
        <details className="group/fold group mt-5">
          <summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center font-heading text-base font-bold link [&::-webkit-details-marker]:hidden gap-1.5">
            What the licence covers
            {" "}
            <FoldCaret />
          </summary>{" "}
          <div className="mt-3 max-w-2xl space-y-3 text-base leading-relaxed text-soft">
            <p>
              The dates and figures themselves are federal records with no copyright, and you can always take them from
              the State Department and DOL directly. The licence covers our compilation of them in these files: the
              months gathered in one place, the cells parsed, the readings kept.
            </p>{" "}
            <p>
              Copies downloaded before {longDate(OPEN_DATA_NC_FROM)} keep the CC BY 4.0 licence they were offered under.
              It covers these files and the snapshots above only. The rest of the site&rsquo;s compiled data stays under{" "}
              <a href="/terms#acceptable-use" className="link">
                the Terms
              </a>
              .
            </p>
          </div>
        </details>
      </section>
    </div>
  );
}

/** What a file or a figure holds, one press away. The words stay in the served page. */
function Contents({ children }: { children: React.ReactNode }) {
  return (
    <details className="group/fold group">
      <summary className="link inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-base font-bold [&::-webkit-details-marker]:hidden">
        What&rsquo;s in it <FoldCaret />
      </summary>{" "}
      <p className="text-base leading-relaxed text-soft">{children}</p>
    </details>
  );
}

function DatasetPanel<T extends object>({
  title,
  caption,
  summary,
  stats,
  source,
  columns,
  preview,
  files,
  fields,
}: {
  title: string;
  caption: string;
  summary: string;
  stats: Array<[string, string]>;
  source: { label: string; href: string };
  columns: Array<keyof T & string>;
  preview: T[];
  files: { csv: string; json: string };
  fields: Array<[keyof T & string, string]>;
}) {
  return (
    <section className="flex flex-col bg-tint">
      <div className="border-b-3 border-border p-5 sm:p-6">
        <h2 className="font-heading text-2xl font-bold">{title}</h2>{" "}
        <p className="mt-2 text-base leading-relaxed text-soft">{summary}</p>{" "}
        {/* The first stat is a span of two dates, so on a phone it takes its own row. */}
        <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 max-sm:[&>:first-child]:col-span-2">
          {stats.map(([label, value]) => (
            <div key={label} className="min-w-0 bg-tint px-3 py-2 border-2 border-border">
              <dt className="text-sm font-semibold text-muted-foreground">{label}</dt>{" "}
              <dd className="mt-0.5 font-heading text-base font-bold break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </div>{" "}

      {preview.length > 0 && (
        <ScrollBox label="The first rows of the file" className="border-b border-border bg-muted/60">
          <table className="w-full min-w-[26rem] border-collapse font-mono text-sm">
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr className="border-b-2 border-border">
                {columns.map((c) => (
                  <th key={c} scope="col" className="px-3 py-2 text-left font-bold">
                    {c}{" "}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {preview.map((r, i) => (
                <tr key={i} className="border-b border-border/40 last:border-b-0">
                  {columns.map((c) => (
                    <td key={c} className="px-3 py-1.5 whitespace-nowrap">
                      {String(r[c] ?? "")}{" "}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollBox>
      )}{" "}

      <div className="flex flex-1 flex-col gap-4 p-5 sm:p-6">
        <div className="flex flex-wrap gap-3">
          <a
            href={files.csv}
            download
            className={buttonVariants({ variant: "default", size: "lg" })}
          >
            <FileCsvIcon className="size-5" weight="bold" aria-hidden="true" />
            Download CSV
            <DownloadSimpleIcon className="size-4" weight="bold" aria-hidden="true" />
          </a>{" "}
          <a
            href={files.json}
            className={buttonVariants({ variant: "outline", size: "default" })}
          >
            <BracketsCurlyIcon className="size-5" weight="bold" aria-hidden="true" />
            JSON
          </a>
        </div>{" "}
        <p className="text-sm text-muted-foreground">
          From the{" "}
          <a href={source.href} className="link" rel="noopener noreferrer" target="_blank">
            {keepWhole(source.label)}
          </a>
          . Updated the day it changes.
        </p>{" "}
        <details className="group/fold group">
          <summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center font-heading text-base font-bold link [&::-webkit-details-marker]:hidden gap-1.5">
            Columns
            {" "}
            <FoldCaret />
          </summary>{" "}
          <dl className="mt-2 space-y-2 text-sm">
            {fields.map(([name, what]) => (
              <div key={name}>
                <dt className="inline font-mono font-bold">{name}</dt>{" "}
                <dd className="inline text-soft">{what}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    </section>
  );
}
