/**
 * The pages whose list of cases is a preset of the one search (audit item 2, Dec 9 2026): the decided PERM cases
 * (/perm-cases), the wage request, LCA and seasonal boards, and a filing month's page (/perm-queue/<month>).
 *
 * OWNS: what each page's list holds, in two parts. The scope is what the page is about (its program, a wage request's
 * PERM visa, a month's filings): it fills each of those fields an address leaves empty, so an old link to the page
 * (`/pwd-cases?q=Acme`, `/perm-cases?state=CA`) still means that page's cases. The defaults (an order, the decided
 * statuses) apply only to an address with no search at all. A plain module: the pages, the search and the tests read it.
 */

import { PWD_VISA_CLASS } from "@/lib/changeProgram";
import { EMPTY_COURT } from "./courts";
import type { SearchQuery } from "./query";

/**
 * The fields a page's scope may fill: its programs, its visa class and a filing range; `courts` picks the immigration
 * courts (/immigration-courts/explore) when the address picks no program.
 */
export type Scope = Partial<Pick<SearchQuery, "programs" | "visas" | "filedFrom" | "filedTo">> & { courts?: true };

/** The filters that keep a button of their own on the pages whose first screen is the box: the first two in the panel's order. */
export const OPEN_FILTERS = 2;

export interface SearchPreset {
  /** What the page is about: each field the address leaves empty takes the scope's value. */
  scope?: Scope;
  /** What a bare address opens: an order, the statuses the page leads with. */
  defaults?: Partial<SearchQuery>;
}

/** The search with each scoped field it leaves empty filled in. A filing range is one field: either end keeps it. */
export function withScope(q: SearchQuery, scope: Scope | undefined): SearchQuery {
  if (!scope) return q;
  const out: SearchQuery = { ...q };
  if (scope.programs && q.programs.length === 0) out.programs = [...scope.programs];
  if (scope.visas && q.visas.length === 0) out.visas = [...scope.visas];
  if ((scope.filedFrom || scope.filedTo) && !q.filedFrom && !q.filedTo) {
    out.filedFrom = scope.filedFrom ?? null;
    out.filedTo = scope.filedTo ?? null;
  }
  if (scope.courts && !q.court.on && q.programs.length === 0) out.court = { ...q.court, on: true };
  return out;
}

/** Whether the search leaves any of the scope's fields empty. */
export function scopeMissing(q: SearchQuery, scope: Scope | undefined): boolean {
  if (!scope) return false;
  const filled = withScope(q, scope);
  return (
    filled.programs !== q.programs ||
    filled.visas !== q.visas ||
    filled.filedFrom !== q.filedFrom ||
    filled.filedTo !== q.filedTo ||
    filled.court !== q.court
  );
}

/** The search a page shows for an address: a bare one opens the scope and the defaults, any other is scoped. */
export function presetQuery(q: SearchQuery, preset: SearchPreset | undefined, bare: boolean): SearchQuery {
  if (!preset) return q;
  return bare ? { ...withScope(q, preset.scope), ...preset.defaults } : withScope(q, preset.scope);
}

/**
 * /perm-cases: decided PERM cases, newest decision first. Take Decided off and the cases still waiting show; every
 * old address of the page (?status=certified, ?fy=, ?soc=, ?state=, ?employer=, ?filed=) stays PERM.
 */
export const PERM_CASES: SearchPreset = {
  scope: { programs: ["perm"] },
  defaults: { groups: ["approved", "denied", "withdrawn"], sort: "decided-desc" },
};

/**
 * /pwd-cases: PERM wage requests, as the board counts them (permScope, src/lib/db/pwdCases.ts). The "Visa: PERM" chip
 * takes the scope off, and the visa filter lists the H-1B, H-1B1 and E-3 requests apart.
 */
export const PWD_CASES: SearchPreset = { scope: { programs: ["pwd"], visas: [PWD_VISA_CLASS] } };

/** /lca-cases: H-1B, H-1B1 and E-3 labor condition applications. */
export const LCA_CASES: SearchPreset = { scope: { programs: ["lca"] } };

/** /seasonal-cases: H-2A, H-2B and CW-1 filings, every form of each. */
export const SEASONAL_CASES: SearchPreset = { scope: { programs: ["h2a", "h2b", "cw1"] } };

/**
 * /immigration-courts/explore: the immigration courts' decisions, by fiscal year on arrival. Pick a DOL program too and
 * its cases list beside them.
 */
export const COURT_DECISIONS: SearchPreset = {
  scope: { courts: true },
  defaults: { court: { ...EMPTY_COURT, on: true, group: ["fy"], sort: { key: "fy", dir: "desc" } } },
};

/** /perm-queue/<month>: the PERM cases filed in that month, from DOL's files and its live record alike. */
export function monthCases(month: string): SearchPreset {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) throw new Error(`"${month}" isn't a month (like 2025-11)`);
  const last = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
  return { scope: { programs: ["perm"], filedFrom: `${month}-01`, filedTo: `${month}-${String(last).padStart(2, "0")}` } };
}
