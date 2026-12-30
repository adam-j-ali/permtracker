"use client";

import Link from "next/link";
import { useId, useMemo } from "react";

import { SplitBar } from "@/components/data/FigureVisual";
import { FilterableStatTable, type CsvSpec, type StatColumn } from "@/components/tools/FilterableStatTable";
import { useQueryString, writeQuery } from "@/components/ui/pagination";
import { SITE_URL } from "@/lib/constants/site";
import { entityHref } from "@/lib/entityPayload";
import { FIELD_BOX } from "@/lib/fieldBox";
import { AREA_PARAM, DEFAULT_AREA, unpackTwoYearRows, withinShare, type PackedTwoYearAreas, type TwoYearArea, type TwoYearRow } from "@/lib/layoffTwoYears";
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
        <Link href={entityHref("employer", r[0])} className="link">
          {r[1]}
        </Link>
      ) : (
        <span className="font-bold">{r[1]}</span>
      ),
  },
  {
    key: "within",
    label: "Filed after a notice",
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
    label: "Jobs in them",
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

const CSV = (area: Pick<TwoYearArea, "key">, through: string): CsvSpec<TwoYearRow> => ({
  filename: `perm-within-two-years-of-layoff-notice-${area.key.toLowerCase()}-${through}.csv`,
  header: ["employer", "applications", "within_two_years_of_a_notice", "notices", "jobs_in_notices", "first_notice", "latest_notice", "permtracker_url"],
  row: (r) => [r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[0] ? `${SITE_URL}/perm-employers/${r[0]}` : null],
});

const GROUPS: { kind: TwoYearArea["kind"]; label: string }[] = [
  { kind: "region", label: "Region" },
  { kind: "all", label: "Everywhere" },
  { kind: "state", label: "States" },
  { kind: "metro", label: "Metro areas" },
];

const areaLabel = (a: Pick<TwoYearArea, "kind" | "label">) => (a.kind === "state" ? warnStateName(a.label) : a.label);

export function LayoffTwoYearsTable({ packed, since, through }: { packed: PackedTwoYearAreas; since: string; through: string }) {
  const { areas } = packed;
  const picked = new URLSearchParams(useQueryString()).get(AREA_PARAM);
  const area = areas.find((a) => a.key === picked) ?? areas.find((a) => a.key === DEFAULT_AREA) ?? areas[0]!;
  const rows = useMemo(() => unpackTwoYearRows(packed, area.key), [packed, area.key]);
  const share = withinShare(area);
  const selectId = useId();
  const sinceWords = warnDate(since.slice(0, 7), "long");
  return (
    <div className="mt-4">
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
            <strong>{formatWholeShare(share)}</strong> {`of the ${formatInt(area.applications)} PERM applications in ${areaLabel(area)} filed since ${sinceWords} and decided (${formatInt(area.within)} of them) came from an employer that had filed a layoff notice there in the two years before: ${formatInt(area.companies)} ${area.companies === 1 ? "employer" : "employers"}.`}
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
      {rows.length > 0 ? (
        <div className="mt-6">
          <FilterableStatTable<TwoYearRow>
            key={area.key}
            rows={rows}
            columns={COLUMNS}
            searchText={(r) => r[1]}
            searchPlaceholder="Search by employer"
            initialSort="within"
            address="two"
            caption={`Employers that filed PERM applications within two years of a layoff notice in ${areaLabel(area)}, applications decided through ${warnDate(through, "long")}`}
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
