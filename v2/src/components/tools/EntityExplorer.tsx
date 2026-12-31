"use client";

import { useCallback, useMemo } from "react";

import { MIN_TOTAL_FOR_BULK, unpackRow, type EntityKind, type EntityRow, type PackedRow } from "@/lib/entityPayload";
import { searchEntities } from "@/lib/fetchEntities";
import { entitySearchText } from "@/lib/lists/entityList";
import { LiveOnlyEmployerResults } from "@/components/entities/LiveOnlyEmployerResults";

import {
  ATTORNEY_COLUMNS,
  ATTORNEY_CSV,
  EMPLOYER_COLUMNS,
  EMPLOYER_CSV,
  OCCUPATION_COLUMNS,
  OCCUPATION_CSV,
  approvalFacet,
  firmRecentFacet,
  recentFacet,
  sizeFacet,
  socFacet,
  stateFacet,
} from "./entityColumns";
import { FilterableStatTable } from "./FilterableStatTable";

/**
 * The searchable index of one entity kind.
 *
 * The page hands it a server-rendered seed. From the visitor's first search, sort, filter or page, each page comes
 * from `/api/perm-entities/<kind>`, sorted, searched and filtered there, at most 100 rows a request (Nov 29 2026:
 * the whole kind in one answer was a one-request copy of the list).
 */

/** The filters in the open above a list: the first two, in the order the list states them. */
const OPEN_FACETS = 2;

const CONFIG = {
  employer: {
    columns: EMPLOYER_COLUMNS,
    csv: EMPLOYER_CSV,
    facets: [stateFacet, recentFacet, sizeFacet, approvalFacet],
    noun: "employers",
    placeholder: "Microsoft, Deloitte, a hospital…",
    caption:
      "Every PERM sponsor with filings, certifications, denials, approval rate and typical processing days",
    searchText: entitySearchText("employer"),
  },
  attorney: {
    columns: ATTORNEY_COLUMNS,
    csv: ATTORNEY_CSV,
    facets: [stateFacet, firmRecentFacet, sizeFacet, approvalFacet],
    noun: "law firms",
    placeholder: "Fragomen, Berry Appleman…",
    caption:
      "Every law firm filing PERM cases with volume, approval rate and typical processing days",
    searchText: entitySearchText("attorney"),
  },
  occupation: {
    columns: OCCUPATION_COLUMNS,
    csv: OCCUPATION_CSV,
    facets: [socFacet, sizeFacet, approvalFacet],
    noun: "occupations",
    placeholder: "Software developers, 15-1252…",
    caption:
      "Every PERM occupation with filings, typical offered wage, approval rate and typical processing days",
    searchText: entitySearchText("occupation"),
  },
} as const;

export function EntityExplorer({
  kind,
  rows,
  total,
  listTotal,
}: {
  kind: EntityKind;
  rows: EntityRow[];
  total: number;
  /** Rows the table pages over on the server (five filings or more). */
  listTotal: number;
}) {
  const cfg = CONFIG[kind];
  const serverList = useMemo(
    () => ({
      endpoint: `/api/perm-entities/${kind}`,
      decode: (raw: unknown) => unpackRow(raw as PackedRow),
      listTotal,
    }),
    [kind, listTotal],
  );
  // The search answers from two corpora. `rows` is the published disclosure
  // record and goes in the table; `live` is employers we only know about from
  // DOL's live per-case feed - tens of thousands of them - and they carry
  // none of the table's figures, so they
  // render underneath it in their own words. `live` is always empty for
  // law firms and occupations: the live feed names neither.
  //
  // `localHasRows` decides HOW MUCH to ask for, and that is what keeps a
  // wider trigger from being a cost regression:
  //
  //   table came up empty -> both halves. The published search is a LIKE the
  //     database serves by walking every employer row, and this is the only
  //     case where its rows are wanted.
  //   table answered      -> the live half alone, an indexed prefix range
  //     (worst measured 2-char prefix: 5,365 rows). Needed because a search
  //     matching a published sponsor tells us nothing about whether an
  //     unpublished one matches too: a name can match a few published
  //     sponsors and still hide a live-only employer of the same name.
  //
  // For law firms and occupations that second case is a request that can only
  // ever return an empty list, so it is not made at all.
  const searchRemote = useCallback(
    async (text: string, localHasRows: boolean) => {
      if (localHasRows && kind !== "employer") return { rows: [] };
      const { rows: found, live, more, liveMore } = await searchEntities(kind, text, {
        onlyLive: localHasRows,
      });
      return {
        rows: found,
        more,
        extra:
          live.length > 0 ? (
            <LiveOnlyEmployerResults hits={live} query={text} more={liveMore} />
          ) : undefined,
      };
    },
    [kind],
  );

  // A column empty in every row says nothing and takes a column's width: the state, while the list holds none.
  const noState = rows.every((r) => !r.state);
  return (
    <FilterableStatTable<EntityRow>
      rows={rows}
      columns={cfg.columns.filter((c) => !(noState && c.key === "state"))}
      facets={cfg.facets.filter((f) => !(noState && f.key === "state"))}
      openFacets={OPEN_FACETS}
      csv={cfg.csv}
      searchText={cfg.searchText}
      searchPlaceholder={cfg.placeholder}
      initialSort="total"
      address=""
      caption={cfg.caption}
      noun={cfg.noun}
      totalCount={total}
      serverList={serverList}
      fullListFloor={MIN_TOTAL_FOR_BULK}
      searchRemote={searchRemote}
      queryFromUrl
      suggestKind={kind}
    />
  );
}
