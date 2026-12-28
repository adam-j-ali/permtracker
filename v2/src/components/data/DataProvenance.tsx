import Link from "next/link";
import { Fragment } from "react";
import { WarningIcon } from "@phosphor-icons/react/ssr";

import { CiteThis } from "@/components/data/CiteThis";
import { FinePrint } from "@/components/data/FinePrint";
import { OnetMark } from "@/components/data/OnetMark";
import { PageUseful } from "@/components/data/PageUseful";
import { getFreshness, type DatasetFreshness } from "@/lib/db/publicData";
import { coverageFor, datasetLabel, inWeeklyDigest, isNewsFeed } from "@/lib/datasetCoverage";
import { cn } from "@/lib/utils";
import { MONTH_ABBR } from "@convex/lib/months";
import { easternDay } from "@convex/lib/time";
import { softFail } from "@/lib/softRead";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * Where a page's figures came from, rendered beside them: one visible line
 * naming each dataset and the date it runs to, read from the registry the
 * ingests maintain. Each source's full name, its cadence and what it INCLUDES
 * (decided cases only, pending included, no wage) fold under "The sources in
 * full", beside the citation (Nov 1 2026: source text is the lowest priority
 * on a page, so it waits behind one line). A dataset that has stopped
 * refreshing is the exception and stays in the open. Folded text stays in
 * the page, for search engines and for anyone who opens it.
 *
 * Every data page also says how its figures are counted and how to report a
 * mistake, the same line an article ends with (Oct 28 2026, E-E-A-T:
 * scripts/audit_trust.py finds this block by `data-provenance`).
 *
 * Each dataset's name carries the date the page was rendered with, as
 * `data-dataset` and `data-as-of` (stamped()): scripts/check_page_dates.py
 * reads them from the live pages each morning and names any page a day or
 * more behind the date the database holds.
 */
/** The most datasets the open line names: twelve with their dates ran to 620px of small print on a phone. */
const NAMED = 4;

export async function DataProvenance({
  datasets,
  className,
  limits,
  download,
  ask = true,
}: {
  datasets: readonly string[];
  className?: string;
  /** What the page's figures don't say, folded beside the sources. */
  limits?: string;
  /** A file holding figures the page draws: an existing /open-data file or CSV. */
  download?: { href: string; label: string };
  /** Whether it ends with "Did this page answer your question?": off for a part of a page that has its own block. */
  ask?: boolean;
}) {
  const all: Record<string, DatasetFreshness> = await getFreshness().catch(softFail<Record<string, DatasetFreshness>>("DataProvenance.getFreshness", {}));
  // A type-guard filter: .filter(Boolean) doesn't narrow away the
  // `| undefined` that noUncheckedIndexedAccess puts on all[d].
  const rows = onePerName(
    datasets.map((d) => all[d]).filter((r): r is DatasetFreshness => r !== undefined),
  );
  if (rows.length === 0) return null;
  const stale = rows.filter((r) => r.stale);
  const fresh = rows.filter((r) => !r.stale);
  // One more than the line holds is still named: "and 1 more" says less than its name.
  const named = fresh.length > NAMED ? fresh.slice(0, NAMED - 1) : fresh;
  const covered = rows.flatMap((r) => {
    const text = coverageFor(r.dataset);
    return text ? [{ dataset: r.dataset, text }] : [];
  });
  return (
    // A source can be a bare web address with no spaces; on a phone it must wrap
    // anywhere or it pushes the whole page sideways (a State URL did, Oct 5 2026).
    <div data-provenance className={cn(className ?? "mt-6 border-t-2 border-border pt-3", "[overflow-wrap:anywhere]")}>
      {/* A dataset that has stopped refreshing is said in the open: it changes how the figures read. */}
      {stale.map((r) => (
        <Fragment key={r.dataset}>
          {" "}
          <StaleLine r={r} />
        </Fragment>
      ))}{" "}
      {/* One line: what each dataset runs to, how the figures are counted, how to report a mistake. */}
      <p className="text-sm text-muted-foreground">
        {named.map((r, i) => (
          <Fragment key={r.dataset}>
            {i > 0 ? ", " : ""}
            <span className="font-semibold text-soft" {...stamped(r)}>
              {keepWhole(label(r.dataset))}
            </span>
            {when(r)}
          </Fragment>
        ))}
        {fresh.length > named.length ? `, and ${fresh.length - named.length} more sources, each with its date below` : ""}
        {fresh.length > 0 ? ". " : ""}
        <Link href="/methodology" className="link">
          How these figures are counted
        </Link>
        . Spotted an error?{" "}
        <Link href="/contact" className="link">
          Tell us
        </Link>
        ; every fix is dated in the{" "}
        <Link href="/changelog/corrections" className="link">
          corrections log
        </Link>
        .
        {rows.some((r) => inWeeklyDigest(r.dataset)) ? (
          <>
            {" "}
            <Link href="/perm-case-alerts#digest" className="link">
              Get the weekly digest by email
            </Link>
            .
          </>
        ) : null}
      </p>{" "}
      {rows.some((r) => r.dataset === "onet") ? <OnetMark className="mt-2" /> : null}{" "}
      {/* The rest folds, side by side: each source by name with its cadence and what it includes, and the citation. */}
      <div className="flex flex-wrap items-start gap-x-6">
        {fresh.length > 0 || covered.length > 0 ? (
          <FinePrint summary="The sources in full" className="mt-1">
            {/* Keyed Fragments with a space: mapped paragraphs otherwise reach a text extractor as one run. */}
            {fresh.map((r) => (
              <Fragment key={r.dataset}>
                {" "}
                {/* A source the line above leaves out carries its stamp here, so the morning's check still reads it. */}
                <p {...(named.includes(r) ? {} : stamped(r))}>
                  <span className="font-bold text-soft">{keepWhole(label(r.dataset))}:</span> <SourceName source={r.source} />
                  {r.asOf || isNewsFeed(r.dataset) ? <>,{when(r, "data through")}</> : null}
                  {r.cadence ? <>, {r.cadence.toLowerCase()}</> : null}
                </p>
              </Fragment>
            ))}{" "}
            {covered.length > 0 ? (
              <p className="pt-1 font-bold text-soft">{covered.length === 1 ? "What this data includes" : "What each source includes"}</p>
            ) : null}{" "}
            {covered.map((c) => (
              <Fragment key={`c-${c.dataset}`}>
                {" "}
                <p>
                  <span className="font-bold text-soft">{keepWhole(label(c.dataset))}:</span> {keepWhole(c.text)}
                </p>
              </Fragment>
            ))}
          </FinePrint>
        ) : null}{" "}
        {limits ? (
          <FinePrint summary="What these figures don't say" className="mt-1">
            <p>{keepWhole(limits)}</p>
          </FinePrint>
        ) : null}{" "}
        <CiteThis dataThrough={latest(rows)} />{" "}
        {download ? (
          <a href={download.href} download className="link mt-1 inline-flex min-h-11 items-center text-sm font-bold">
            {keepWhole(download.label)}
          </a>
        ) : null}
      </div>{" "}
      {ask ? <PageUseful /> : null}
    </div>
  );
}

/**
 * Datasets that share a public name (every place people report cases) are one source to a reader: the one still
 * refreshing with the newest date stands for them, so the line never says a name twice and warns only when all stopped.
 */
function onePerName(rows: readonly DatasetFreshness[]): DatasetFreshness[] {
  const kept = new Map<string, DatasetFreshness>();
  for (const r of rows) {
    const had = kept.get(label(r.dataset));
    const better = !had || (had.stale && !r.stale) || (had.stale === r.stale && (r.asOf ?? "") > (had.asOf ?? ""));
    if (better) kept.set(label(r.dataset), r);
  }
  return [...kept.values()];
}

/**
 * The dataset and the date this render printed for it, as attributes a checker can read from the page's HTML without
 * parsing its words: `as_of` exactly as the registry holds it ("2026-11-30", "2026-11", "2026Q3").
 */
function stamped(r: DatasetFreshness): { "data-dataset": string; "data-as-of": string } {
  return { "data-dataset": r.dataset, "data-as-of": r.asOf ?? "" };
}

/** The end of a wage year or a fiscal year in force: how long the figures apply, a day the data itself can't have reached. */
const isAhead = (day: string) => day.length === 10 && day > easternDay();

/**
 * The newest date any of the page's datasets runs to, as the lines print it. A day still ahead (the end of a wage
 * year or a fiscal year in force) isn't how far the page's data runs, so it's left out.
 */
function latest(rows: DatasetFreshness[]): string | null {
  const dates = rows.map((r) => r.asOf).filter((d): d is string => !!d && /^\d{4}-\d{2}/.test(d) && !isAhead(d));
  if (dates.length === 0) return null;
  return fmt(dates.reduce((a, b) => (a > b ? a : b)));
}

/** A source by its name; one stored as a bare address is a link named by its site. */
function SourceName({ source }: { source: string }) {
  const site = /^https:\/\/(?:www\.)?([^/]+)\S*$/.exec(source)?.[1];
  if (!site) return keepWhole(source);
  return (
    <a href={source} target="_blank" rel="noopener noreferrer" className="link">
      {site}
    </a>
  );
}

/**
 * A dataset whose ingest has stopped. The figures stay as they are (they are
 * the last real measurement); what changes is that the page stops implying
 * they're current. Shown only when `stale` is set, which needs both the age
 * and the budget to be known: an unreadable date isn't evidence of staleness,
 * and a warning on every page teaches people to ignore the one that matters.
 */
function StaleLine({ r }: { r: DatasetFreshness }) {
  // Read within the last day: the source itself has posted nothing newer (an agency between updates), so the line says
  // that, rather than calling our own reading stopped.
  if (r.readRecently) {
    return (
      <p className="mt-2 flex items-start gap-2 border-2 border-data-warn bg-data-warn/8 px-3 py-2 text-sm text-soft first:mt-0" {...stamped(r)}>
        <WarningIcon className="mt-0.5 h-4 w-4 shrink-0 text-data-warn-ink" weight="fill" aria-hidden="true" />{" "}
        <span>
          <b className="font-bold text-data-warn-ink">
            {keepWhole(label(r.dataset))}: nothing newer at the source{r.asOf ? ` since ${fmt(r.asOf)}` : ""}.
          </b>{" "}
          These are the newest figures it has posted. Source: <SourceName source={r.source} />.
        </span>
      </p>
    );
  }
  return (
    <p
      className="mt-2 flex items-start gap-2 border-2 border-data-warn bg-data-warn/8 px-3 py-2 text-sm text-soft first:mt-0"
      {...stamped(r)}
    >
      <WarningIcon className="mt-0.5 h-4 w-4 shrink-0 text-data-warn-ink" weight="fill" aria-hidden="true" />{" "}
      <span>
        <b className="font-bold text-data-warn-ink">
          {keepWhole(label(r.dataset))}: not refreshed{agePhrase(r)}.
        </b>{" "}
        {r.cadence ? <>It should update {r.cadence.toLowerCase()}, so the</> : "The"} figures below are the last ones that
        arrived and may be out of date. Source: <SourceName source={r.source} />
        {r.asOf ? <>, data through {fmt(r.asOf)}</> : null}.
      </span>
    </p>
  );
}

/**
 * How overdue, in the plainest words that stay true.
 *
 * Returns an empty string when the age is unknown, so the sentence degrades
 * to "X: not refreshed." rather than "not refreshed in null days".
 */
function agePhrase(r: DatasetFreshness): string {
  if (r.ageDays === null) return "";
  if (r.ageDays === 1) return " in a day";
  return ` in ${r.ageDays} days`;
}

const label = datasetLabel;

/**
 * The date a dataset's source line gives it, as a sentence's start: "Data through Nov 25, 2026", or a news feed's
 * "Checked Nov 25, 2026". For a page that lists datasets under their names rather than drawing their figures
 * (/open-data), so it dates each one as this block does.
 */
export function sourceDate(r: DatasetFreshness): string | null {
  const w = when(r, "data through").trim();
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : null;
}

/**
 * The date a source line gives a dataset: what its data runs to, or for a news feed when we last checked it and its
 * newest item (isNewsFeed), so a quiet feed doesn't read as one nobody has looked at.
 */
function when(r: DatasetFreshness, through = "through"): string {
  const checked = isNewsFeed(r.dataset) && r.fetchedAt > 0 ? easternDay(r.fetchedAt) : null;
  if (!checked) return r.asOf ? ` ${isAhead(r.asOf) ? "in force through" : through} ${fmt(r.asOf)}` : "";
  const newest = r.asOf && r.asOf.slice(0, 10) !== checked ? `, newest ${fmt(r.asOf.slice(0, 10))}` : "";
  return ` checked ${fmt(checked)}${newest}`;
}

/** A registry date as its source lines print it, for a page that lists datasets in its own layout (/methodology). */
export function asOfLabel(iso: string): string {
  return fmt(iso);
}

function fmt(iso: string): string {
  // "2026-06-30" -> "Jun 30, 2026"; "2026-09" -> "Sep 2026"; else verbatim.
  // eslint-disable-next-line security/detect-unsafe-regex -- safe-regex counts the fixed {2} inside the optional part as nesting; the match is linear
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(iso);
  if (!m) return iso;
  const name = MONTH_ABBR[Number(m[2]) - 1];
  return m[3] ? `${name} ${Number(m[3])}, ${m[1]}` : `${name} ${m[1]}`;
}
