/**
 * What the master search's parts share: the route's answers as the page receives them, and the one colour per status
 * group (certified green, denied red, withdrawn purple, waiting yellow, the rest grey), so the mix, the bars, the
 * comparison and the legend can't drift apart. A plain module.
 */

import type { CompareAnswer, SeriesPoint } from "@/lib/search/engine";
import type { LcaPay } from "@/lib/lcaPay";
import type { CaseAnswer } from "@/lib/search/courtCases";
import type { CourtRow, NameDim } from "@/lib/search/courts";
import type { RecordAnswer } from "@/lib/search/records";
import type { StatusGroup } from "@/lib/search/query";

/** A court's, judge's, nationality's, case type's or custody code's name as the route sends it, with its page. */
export interface CourtNameWire {
  dim: NameDim;
  code: string;
  label: string;
  href?: string;
}

/** One page of the immigration courts' decision counts (/api/search view=courts). */
export interface CourtWire {
  rows: CourtRow[];
  groups: number;
  total: CourtRow;
  page: number;
  per: number;
  /** The names of the values this page shows and the search picked. */
  names: CourtNameWire[];
  /** The day EOIR's file is dated, and its newest full fiscal year. */
  asOf: string | null;
  fy: number | null;
  refused: string[];
  query: string;
}

/** One page of immigration court cases (/api/search view=court-cases), with the names its rows and filters show. */
export type CourtCasesWire = CaseAnswer & { names: CourtNameWire[]; query: string };

/** Every coded value by name (/api/search view=court-names), or those whose names hold the words asked. */
export interface CourtNamesWire {
  names: CourtNameWire[];
  asOf: string | null;
  fy?: number | null;
}

/** The lists of records holding one name (/api/search view=record-lists); `n` is null for one that couldn't be read. */
export interface RecordListsWire {
  lists: { key: string; n: number | null }[];
}

/** One page of a list of records (/api/search view=records): its rows or groups, its count and totals. */
export type RecordWire = RecordAnswer & { query: string };

/** One case as /api/search answers it (the route's caseOf). */
export interface SearchCase {
  program: string;
  caseNumber: string;
  status: string | null;
  statusGroup: StatusGroup;
  filedOn: string | null;
  decidedOn: string | null;
  /** The decision day is the day our check first saw it final, not DOL's own date. */
  decidedSeen: boolean;
  /** The last day a wage request's issued wage is valid, worked out from its decision day (search/wageExpiry.ts). */
  expiresOn?: string | null;
  /** The last day to file the I-140 on a certified PERM, while it's ahead (src/lib/i140LastDay.ts). */
  i140By?: string | null;
  employer: string | null;
  employerSlug: string | null;
  jobTitle: string | null;
  state: string | null;
  wageYearly: number | null;
  firm: string | null;
  firmSlug: string | null;
  form: string | null;
  sources: string[];
  /** On a search about moves: the newest move that matched it, in DOL's words, and its Eastern day. */
  moved?: { from: string; to: string; day: string } | null;
  /** The occupation's job code (its first seven characters), the visa class, and the wage as DOL's file printed it. */
  soc?: string | null;
  visa?: string | null;
  /** The worker's country of citizenship as DOL prints it, on a PERM case. */
  country?: string | null;
  wage?: number | null;
  wageUnit?: string | null;
  /** An LCA's place and pay beyond the index's own, where DOL's file holds it. */
  lca?: LcaPay;
  /**
   * When DOL's live record last saw its status change (an Eastern day), for a wage request, LCA or seasonal case the
   * record holds; `sinceOrEarlier` when it hasn't changed since the record first saw the case.
   */
  since?: string | null;
  sinceOrEarlier?: boolean;
  /**
   * A USCIS receipt's own (Dec 9 2026): the month USCIS received it ("2026-04"), the day its status last moved as our
   * sample saw it, the day the sample last checked it, and its receipt block. A receipt's `since` is the day the sample
   * first saw the status it holds.
   */
  received?: string | null;
  /** The exact day USCIS received it, where its page said so when we checked (search/receivedDays.ts). */
  receivedOn?: string | null;
  movedOn?: string | null;
  checkedOn?: string | null;
  block?: string | null;
  /** A reported case's own: the USCIS office or consulate it names, and whether a petition of it was premium ("yes", "no"). */
  place?: string | null;
  premium?: string | null;
}

export interface ListAnswer {
  rows: SearchCase[];
  total: number;
  page: number;
  per: number;
  refused: string[];
  direct?: { caseNumber: string; kind: "dol" | "receipt" };
  /** What a wage request's number brought in: the PERM cases that used it, in words (search/usedOn.ts). */
  linked?: string[];
  /** When the case index was last brought up to date (ms), or null when that isn't known. */
  updatedAt?: number | null;
  /** The search's shortest address, as the route read it. */
  query: string;
}

/** The program and status counts a page's server read with its first page, so its list's answer arrives whole. */
export interface SeedFacets {
  program: { value: string; n: number }[];
  status_group: { value: string; n: number }[];
}

/** A page's first page of cases, read by the server (MasterSearch `seed`), with the counts for the same search. */
export type SeedAnswer = ListAnswer & { facets?: SeedFacets };

export interface SeriesAnswer {
  points: SeriesPoint[];
  refused: string[];
}

export interface FacetsAnswer {
  /** Null when the field wasn't counted: words alone too common to count it (chipCountsOf, src/lib/search/engine.ts). */
  values: { value: string; n: number }[] | null;
  refused: string[];
}

export type CompareWire = CompareAnswer & { refused: string[] };

/** Each group's fill, as a mark in a chart or the swatch beside its name. */
export const GROUP_FILL: Record<StatusGroup, string> = {
  approved: "bg-chart-green",
  denied: "bg-chart-red",
  withdrawn: "bg-chart-purple",
  waiting: "bg-chart-yellow",
  closed: "bg-chart-sage",
  other: "bg-hatch text-data-none",
};
