/**
 * PERM by worksite state, for /v1/groups/state and the assistant's record tools: the documents /perm-by-state draws
 * (the disclosure aggregate, the state profiles and the map's months), so the figures and the day are the page's and
 * nothing is counted a second time. State names and codes both find a state.
 */
import "server-only";

import { SITE_URL } from "@/lib/constants/site";
import { getDisclosureSummary, getFreshness } from "@/lib/db/publicData";
import { getStateMonths, getStateProfiles, profilesForWindow } from "@/lib/db/states";
import { slugify } from "@/lib/entitySlug";
import { softFail } from "@/lib/softRead";
import { stateName } from "@/lib/usStateNames";

import type { ReadResult } from "./reads";

/** How many of a place's employers, occupations and places an answer names. */
export const GROUP_LIST = 15;
const SOURCE = "U.S. Department of Labor, OFLC PERM disclosure files";
const PAGE = `${SITE_URL}/perm-by-state`;

async function stateRows() {
  const [stats, months, freshness] = await Promise.all([
    getDisclosureSummary(),
    getStateMonths().catch(softFail("api/stateReads.getStateMonths", null)),
    getFreshness().catch(softFail("api/stateReads.getFreshness", {} as Record<string, { asOf: string | null } | undefined>)),
  ]);
  const usual = months?.usual;
  const rows = [...(stats?.byState ?? [])]
    .sort((a, b) => b.total - a.total)
    .map((s) => ({
      name: stateName(s.state),
      slug: slugify(stateName(s.state)),
      code: s.state,
      url: PAGE,
      total: s.total,
      certified: s.certified,
      denied: s.denied,
      withdrawn: s.withdrawn,
      medianDays: s.medianDays,
      medianAnnualWage: s.medianAnnualWage,
      fromFiscalYear: null,
      toFiscalYear: null,
      decisionsFrom: usual?.from ?? null,
      decisionsTo: usual?.to ?? null,
    }));
  return { rows, stats, asOf: freshness["perm-cases"]?.asOf?.slice(0, 10) ?? null };
}

const unread: ReadResult<never> = { ok: false, status: 503, code: "unavailable", message: "The state figures couldn't be read just now. Try again shortly." };

export async function findStates(q: string, take: number): Promise<ReadResult<{ results: Record<string, unknown>[]; more: boolean }>> {
  const { rows, asOf } = await stateRows();
  if (rows.length === 0) return unread;
  const needle = q.trim().toLowerCase();
  const found = needle ? rows.filter((r) => r.code.toLowerCase() === needle || r.name.toLowerCase().includes(needle)) : rows;
  return { ok: true, data: { results: found.slice(0, take), more: found.length > take }, meta: { source: SOURCE, asOf, url: PAGE } };
}

export async function readState(slug: string): Promise<ReadResult<Record<string, unknown>>> {
  const [{ rows, stats, asOf }, held] = await Promise.all([stateRows(), getStateProfiles().catch(softFail("api/stateReads.getStateProfiles", null))]);
  if (rows.length === 0) return unread;
  const want = slug.toLowerCase();
  const row = rows.find((r) => r.slug === want || r.code.toLowerCase() === want);
  if (!row) return { ok: false, status: 404, code: "not_found", message: "No state by that name. Search states to find it.", url: PAGE };
  // The profiles are built after the aggregate, so they're left out while they describe an older set of files, as the page does.
  const profile = profilesForWindow(held, stats?.sourceFiles).find((s) => s.state === row.code);
  return {
    ok: true,
    data: {
      ...row,
      ...(profile
        ? {
            denialRate: profile.denialRate,
            topOccupationShare: profile.topOccupationShare,
            topEmployerShare: profile.topEmployerShare,
            occupations: profile.topOccupations.slice(0, GROUP_LIST).map((o) => ({ socCode: o.key, title: o.label, count: o.count })),
            employers: profile.topEmployers.slice(0, GROUP_LIST).map((e) => ({ name: e.label, count: e.count })),
          }
        : {}),
    },
    meta: { source: SOURCE, asOf, url: PAGE },
  };
}
