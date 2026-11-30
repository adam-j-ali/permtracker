/**
 * What the three entity indexes (employers, law firms, occupations) sort, filter and search by, and their Download
 * CSV. A plain module: the table's columns (src/components/tools/entityColumns.tsx) and the route that pages the
 * list on the server (/api/perm-entities/<kind>) read the same functions, so a sort or a filter is one rule.
 */
import { SITE_URL } from "@/lib/constants/site";
import { MIN_DECIDED_FOR_RATE, approvalRate, type EntityKind, type EntityRow } from "@/lib/entityPayload";
import { socMajorGroup } from "@/lib/socGroups";

import type { CsvSpec } from "./csv";
import type { ListSpec } from "./serverList";

/** Each column's sort value; nulls sort last both ways. */
export const ENTITY_SORTS = {
  rank: (e: EntityRow) => e.rank,
  name: (e: EntityRow) => e.name,
  state: (e: EntityRow) => e.state,
  total: (e: EntityRow) => e.total,
  certified: (e: EntityRow) => e.certified,
  denied: (e: EntityRow) => e.denied,
  approval: (e: EntityRow) => approvalRate(e),
  days: (e: EntityRow) => e.medianDays,
  recent: (e: EntityRow) => e.recent12m,
  wage: (e: EntityRow) => e.medianAnnualWage,
} satisfies Record<string, (e: EntityRow) => string | number | null>;

/** Each filter's value for a row, or null where it doesn't apply. */
export const ENTITY_FACET_VALUES = {
  state: (e: EntityRow) => e.state,
  /** "Still filing" as a fact: any filing in the last 12 months. Not computed yet is no value at all. */
  recent: (e: EntityRow) => (e.recent12m === null ? null : e.recent12m > 0 ? "yes" : "no"),
  /** Approval in bands, with the site's floor: too few decided to rate is its own choice. */
  approval: (e: EntityRow) => {
    if (e.certified + e.denied < MIN_DECIDED_FOR_RATE) return "few";
    const a = approvalRate(e) ?? 0;
    return a >= 0.99 ? "99" : a >= 0.95 ? "95" : a >= 0.9 ? "90" : "under";
  },
  size: (e: EntityRow) => (e.total >= 500 ? "500" : e.total >= 50 ? "50" : e.total >= 5 ? "5" : "1"),
  family: (e: EntityRow) => socMajorGroup(e.code),
} satisfies Record<string, (e: EntityRow) => string | null>;

const FACETS_BY_KIND: Record<EntityKind, (keyof typeof ENTITY_FACET_VALUES)[]> = {
  employer: ["state", "recent", "size", "approval"],
  attorney: ["state", "recent", "size", "approval"],
  occupation: ["family", "size", "approval"],
};

/** What each kind's search box reads. */
export function entitySearchText(kind: EntityKind): (e: EntityRow) => string {
  return kind === "occupation" ? (e) => `${e.name} ${e.code ?? ""}` : (e) => `${e.name} ${e.state ?? ""}`;
}

export function entityListSpec(kind: EntityKind): ListSpec<EntityRow> {
  return {
    sorts: ENTITY_SORTS,
    facets: Object.fromEntries(FACETS_BY_KIND[kind].map((k) => [k, ENTITY_FACET_VALUES[k]])),
    searchText: entitySearchText(kind),
  };
}

function csvFor(filename: string, nameHeader: string, withWage: boolean): CsvSpec<EntityRow> {
  return {
    filename,
    header: [
      "rank",
      nameHeader,
      withWage ? "soc_code" : "state",
      "filings",
      "certified",
      "denied",
      "approval_rate",
      "median_days",
      ...(withWage ? ["median_annual_wage"] : []),
      "permtracker_url",
    ],
    row: (e) => {
      const a = approvalRate(e);
      const base = withWage ? "/perm-wages" : filename.includes("law") ? "/perm-attorneys" : "/perm-employers";
      return [
        e.rank,
        e.name,
        withWage ? e.code : e.state,
        e.total,
        e.certified,
        e.denied,
        a === null ? null : Number((a * 100).toFixed(2)),
        e.medianDays === null ? null : Math.round(e.medianDays),
        ...(withWage ? [e.medianAnnualWage === null ? null : Math.round(e.medianAnnualWage)] : []),
        `${SITE_URL}${base}/${e.slug}`,
      ];
    },
  };
}

export const EMPLOYER_CSV = csvFor("perm-employers.csv", "employer", false);
export const ATTORNEY_CSV = csvFor("perm-law-firms.csv", "law_firm", false);
export const OCCUPATION_CSV = csvFor("perm-occupations.csv", "occupation", true);

export const ENTITY_CSV: Record<EntityKind, CsvSpec<EntityRow>> = {
  employer: EMPLOYER_CSV,
  attorney: ATTORNEY_CSV,
  occupation: OCCUPATION_CSV,
};
