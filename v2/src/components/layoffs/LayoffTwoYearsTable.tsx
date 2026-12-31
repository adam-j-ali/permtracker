"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { useEffect, useId, useState } from "react";

import { SplitBar } from "@/components/data/FigureVisual";
import { RequestFailed } from "@/components/tools/RequestFailed";
import { FilterableStatTable, type CsvSpec, type StatColumn } from "@/components/tools/FilterableStatTable";
import { useQueryString, writeQuery } from "@/components/ui/pagination";
import { SITE_URL } from "@/lib/constants/site";
import { entityHref } from "@/lib/entityPayload";
import { FIELD_BOX } from "@/lib/fieldBox";
import { dataFetch } from "@/lib/net/dataFetch";
import { failureFromError, failureFromResponse, FetchFailureError, type FetchFailure } from "@/lib/fetchFailure";
import { AREA_ID, AREA_PARAM, withinShare, type TwoYearRow, type TwoYearSummary } from "@/lib/layoffTwoYears";
import { formatInt, formatShareOf } from "@/lib/format";
import { formatWholeShare } from "@convex/lib/format";
import { warnDate, warnStateName } from "@/lib/warnStates";

/**
 * One area's answer (the share, as a bar) and the employers behind it, for the
 * area a reader picks. `?area=` holds the pick, so a link opens on it.
 */

const COLUMNS: StatColumn<TwoYearRow>[] = [
  {
    key: "name",
    label: "Employer",
    sortValue: (r) => r[1],
    render: (r) =>
      r[0] ? (
        <IntentLink href={entityHref("employer", r[0])} className="link">
          {r[1]}
        </IntentLink>
      ) : (
        <span className="font-bold">{r[1]}</span>
      ),
  },
  {
    key: "within",
    label: "After a notice",
    numeric: true,
    sortValue: (r) => r[3],
    render: (r) => <span className="font-bold tabular-nums">{formatInt(r[3])}</span>,
  },
  {
    key: "applications",
    label: "All applications",
    numeric: true,
    sortValue: (r) => r[2],
    render: (r) => <span className="tabular-nums">{formatInt(r[2])}</span>,
    fold: true,
  },
  {
    key: "notices",
    label: "Notices",
    numeric: true,
    secondary: true,
    sortValue: (r) => r[4],
    render: (r) => <span className="tabular-nums">{formatInt(r[4])}</span>,
  },
  {
    key: "jobs",
    label: "Jobs in the notices",
    numeric: true,
    sortValue: (r) => r[5],
    render: (r) => <span className="tabular-nums">{r[5] === null ? "not printed" : formatInt(r[5])}</span>,
    fold: true,
  },
  {
    key: "first",
    label: "First notice",
    date: true,
    secondary: true,
    sortValue: (r) => r[6],
    render: (r) => <span className="tabular-nums">{warnDate(r[6], "long")}</span>,
  },
  {
    key: "latest",
    label: "Latest notice",
    date: true,
    sortValue: (r) => r[7],
    render: (r) => <span className="tabular-nums">{warnDate(r[7], "long")}</span>,
    fold: true,
  },
];

const CSV = (area: Pick<TwoYearSummary, "key">, through: string): CsvSpec<TwoYearRow> => ({
  filename: `perm-within-two-years-of-layoff-notice-${area.key.toLowerCase()}-${through}.csv`,
  header: ["employer", "applications", "within_two_years_of_a_notice", "notices", "jobs_in_notices", "first_notice", "latest_notice", "permtracker_url"],
  row: (r) => [r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[0] ? `${SITE_URL}/perm-employers/${r[0]}` : null],
});

const GROUPS: { kind: TwoYearSummary["kind"]; label: string }[] = [
  { kind: "region", label: "Region" },
  { kind: "all", label: "Everywhere" },
  { kind: "state", label: "States" },
  { kind: "metro", label: "Metro areas" },
];

const areaLabel = (a: Pick<TwoYearSummary, "kind" | "label">) => (a.kind === "state" ? warnStateName(a.label) : a.label);

/** The area inside a sentence: "the San Francisco Bay Area (nine counties)", "the states counted", "New Jersey". */
const areaInWords = (a: Pick<TwoYearSummary, "kind" | "label">) =>
  a.kind === "region" ? `the ${a.label}` : a.kind === "all" ? "the states counted" : areaLabel(a);

/** A first of the month reads as its month, any other day as the day. */
const dayWords = (day: string) => warnDate(day.endsWith("-01") ? day.slice(0, 7) : day, "long");

/** "since October 2024", or "from December 31, 2024 to March 31, 2025" where the state's list has months missing. */
const filedWhen = (a: Pick<TwoYearSummary, "since" | "until">) =>
  a.until ? `from ${dayWords(a.since)} to ${warnDate(a.until, "long")}` : `since ${dayWords(a.since)}`;

/** The picked area's rows: the opening area's came with the page, any other's is asked for once it's picked. */
function useAreaRows(key: string, openingKey: string, openingRows: TwoYearRow[]) {
  const [held, setHeld] = useState<{ key: string; rows: TwoYearRow[] | null; failure: FetchFailure | null }>({ key: openingKey, rows: openingRows, failure: null });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (key === openingKey) return;
    let live = true;
    dataFetch(`/api/warn-notices?${new URLSearchParams({ area: key }).toString()}`, { headers: { Accept: "application/json" } })
      .then(async (r) => {
        if (!r.ok) throw new FetchFailureError(await failureFromResponse(r));
        const body = (await r.json()) as { rows?: TwoYearRow[] };
        if (!Array.isArray(body.rows)) throw new Error("malformed answer");
        if (live) setHeld({ key, rows: body.rows, failure: null });
      })
      .catch((e: unknown) => {
        if (live) setHeld({ key, rows: null, failure: failureFromError(e) });
      });
    return () => {
      live = false;
    };
  }, [key, openingKey, tries]);
  const current = key === openingKey ? { rows: openingRows, failure: null } : held.key === key ? held : { rows: null, failure: null };
  const retry = () => {
    setHeld({ key, rows: null, failure: null });
    setTries((n) => n + 1);
  };
  return { rows: current.rows, failure: current.failure, retry };
}

export function LayoffTwoYearsTable({ areas, openingKey, openingRows, through }: { areas: TwoYearSummary[]; openingKey: string; openingRows: TwoYearRow[]; through: string }) {
  const picked = new URLSearchParams(useQueryString()).get(AREA_PARAM);
  const area = areas.find((a) => a.key === picked) ?? areas.find((a) => a.key === openingKey)!;
  const { rows, failure, retry } = useAreaRows(area.key, openingKey, openingRows);
  const share = withinShare(area);
  const selectId = useId();
  return (
    <div id={AREA_ID} className="mt-6 scroll-mt-14">
      <label htmlFor={selectId} className="block text-sm font-bold">
        State or region
      </label>{" "}
      <select
        id={selectId}
        value={area.key}
        onChange={(e) => writeQuery({ [AREA_PARAM]: e.target.value })}
        className={`mt-2 block w-full max-w-md ${FIELD_BOX}`}
      >
        {GROUPS.map((g) => {
          const list = areas.filter((a) => a.kind === g.kind);
          if (list.length === 0) return null;
          return (
            <optgroup key={g.kind} label={g.label}>
              {list
                .slice()
                .sort((x, y) => areaLabel(x).localeCompare(areaLabel(y)))
                .map((a) => (
                  <option key={a.key} value={a.key}>
                    {areaLabel(a)}
                  </option>
                ))}
            </optgroup>
          );
        })}
      </select>{" "}
      {share === null ? null : (
        <div className="mt-5 max-w-3xl">
          <p className="text-lg leading-relaxed" data-answer="">
            <strong>{formatWholeShare(share)}</strong> {`of the ${formatInt(area.applications)} PERM applications in ${areaInWords(area)} filed ${filedWhen(area)} and decided (${formatInt(area.within)} of them) came from an employer that had filed a layoff notice there in the two years before: ${formatInt(area.companies)} ${area.companies === 1 ? "employer" : "employers"}.`}
          </p>{" "}
          <SplitBar
            className="mt-3"
            parts={[
              { value: area.within, tone: "info" },
              { value: area.applications - area.within, tone: "none" },
            ]}
            label={`${formatShareOf(area.within, area.applications)} of the applications came from an employer with a notice`}
          />
        </div>
      )}{" "}
      {failure ? (
        <RequestFailed what="The employer list" failure={failure} onRetry={retry} className="mt-6 bg-tint p-4 border-2 border-border" />
      ) : rows === null ? (
        <p className="mt-6 text-base text-muted-foreground" role="status">
          Reading the employers.
        </p>
      ) : rows.length > 0 ? (
        <div className="mt-6">
          <FilterableStatTable<TwoYearRow>
            key={area.key}
            rows={rows}
            columns={COLUMNS}
            searchText={(r) => r[1]}
            searchPlaceholder="Search by employer"
            initialSort="within"
            address="two"
            caption={`Employers that filed PERM applications within two years of a layoff notice in ${areaInWords(area)}, applications decided through ${warnDate(through, "long")}`}
            noun="employers"
            csv={CSV(area, through)}
            pageSize={10}
            suggestText={(r) => r[1]}
          />
        </div>
      ) : null}
    </div>
  );
}
