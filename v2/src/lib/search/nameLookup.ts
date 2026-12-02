/**
 * The name lookup a search box asks while someone types: the employers, law firms and occupations whose names hold
 * the words, from the cached `?q=` route the index pages use (/api/perm-entities/<kind>), the three kinds at once. The
 * site-wide palette and the homepage's one box both ask it here, so they find the same names the same way.
 *
 * A FAILED KIND IS NOT AN EMPTY ONE. Each kind says whether it failed, so a box can tell "nothing matches" from
 * "couldn't ask" (a dead network, a 500) and say which.
 */
import { dataFetch } from "@/lib/net/dataFetch";
import { entityHref, type EntityPayload } from "@/lib/entityPayload";
import { SEARCH_TEXT_MAX } from "./limits";

export const NAME_KINDS = [
  { kind: "employer", base: "/perm-employers", label: "Employer", plural: "employers" },
  { kind: "attorney", base: "/perm-attorneys", label: "Law firm", plural: "law firms" },
  { kind: "occupation", base: "/perm-wages", label: "Occupation", plural: "occupations" },
] as const;

export type NameKind = (typeof NAME_KINDS)[number];

export interface NameMatch {
  name: string;
  href: string;
  /** Filings behind the page; for an employer DOL hasn't published yet, the live cases held. */
  total: number;
  /** An employer DOL hasn't published yet: in the live feed only. */
  live: boolean;
}

export interface KindMatches {
  kind: NameKind;
  rows: NameMatch[];
  /** More names match than were asked for. */
  more: boolean;
  failed: boolean;
}

/** Employers DOL hasn't published yet that one answer shows at most. */
const LIVE_SHOWN = 3;

/** The names holding `text`, `perKind` of each kind at most (plus a few unpublished employers), each kind apart. */
export async function lookupNames(text: string, perKind: number): Promise<KindMatches[]> {
  const needle = text.trim().slice(0, SEARCH_TEXT_MAX);
  return Promise.all(
    NAME_KINDS.map(async (kind): Promise<KindMatches> => {
      try {
        const res = await dataFetch(`/api/perm-entities/${kind.kind}?q=${encodeURIComponent(needle)}&limit=${perKind}`);
        if (!res.ok) return { kind, rows: [], more: false, failed: true };
        const payload = (await res.json()) as EntityPayload;
        // A row without a slug has no page: String(null) would link "/null".
        const rows: NameMatch[] = payload.rows
          .slice(0, perKind)
          .filter((r) => typeof r[0] === "string" && r[0] !== "")
          .map((r) => ({ name: String(r[1]), href: `${kind.base}/${String(r[0])}`, total: Number(r[3]) || 0, live: false }));
        // Employers DOL hasn't published yet (23% of the employers held): in the answer, and kept.
        for (const h of (payload.live ?? []).slice(0, LIVE_SHOWN)) {
          if (!h.slug) continue;
          rows.push({ name: h.name, href: entityHref("employer", h.slug), total: h.cases, live: true });
        }
        return { kind, rows, more: Boolean(payload.more || payload.liveMore), failed: false };
      } catch {
        return { kind, rows: [], more: false, failed: true };
      }
    }),
  );
}
