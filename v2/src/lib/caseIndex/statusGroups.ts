/**
 * The case index's status groups: the one rule that puts any case, in any program, in one of six groups.
 *
 * Owns: the six groups (INDEX_GROUPS), which of them are decided (FINAL_GROUPS), how each DOL tint maps to a group
 * (TINT_GROUP) and how each USCIS group does (USCIS_KEY_GROUP). It decides nothing about a status word itself: a DOL
 * word goes through `caseStatusTint`'s ordered rules (src/lib/statusTone.ts) and a USCIS title through
 * USCIS_STATUS_GROUPS (src/lib/uscis/statusGroups.ts). scripts/lib_status_groups.py applies the same rule from
 * scripts/data/status_groups.json, which statusGroupsDocument.ts writes from here.
 *
 * Plain module (no server-only import), so a case chip in the browser can call it.
 */
import { canonicalStatus } from "@/lib/caseStatusVocabulary";
import { caseStatusTint, type CaseStatusTint } from "@/lib/statusTone";
import { USCIS_STATUS_GROUPS } from "@/lib/uscis/statusGroups";

export const INDEX_GROUPS = ["waiting", "approved", "denied", "withdrawn", "closed", "other"] as const;
export type IndexGroup = (typeof INDEX_GROUPS)[number];

/** The groups that mean the agency is done with the case. "other" is not one: it says nothing about where it stands. */
export const FINAL_GROUPS: ReadonlySet<IndexGroup> = new Set(["approved", "denied", "withdrawn", "closed"]);

/**
 * A DOL tint as a group. Out of filing order (an RFI, an audit, an appeal) is still waiting on DOL. "flat" is a case
 * decided some other way (archived, returned, a Board ruling); an empty status is "other", never "closed".
 */
export const TINT_GROUP: Readonly<Record<CaseStatusTint, IndexGroup>> = {
  wait: "waiting",
  aside: "waiting",
  good: "approved",
  withdrawn: "withdrawn",
  bad: "denied",
  flat: "closed",
};

/** The group a DOL status word is in, any program, any casing. */
export function dolStatusGroup(status: string | null | undefined): IndexGroup {
  const u = canonicalStatus(status ?? "");
  return u ? TINT_GROUP[caseStatusTint(u)] : "other";
}

/**
 * Each USCIS group (USCIS_STATUS_GROUPS' keys) as an index group, and whether it means USCIS is done. An evidence
 * request is still waiting. A revocation and a rejection are USCIS's no, as REVOKED and REJECTED are DOL's
 * (statusTone.ts). "decided" is decided with the outcome only in the letter; "no-reading" says nothing either way.
 */
export const USCIS_KEY_GROUP: Readonly<Record<string, { group: IndexGroup; final: boolean }>> = {
  waiting: { group: "waiting", final: false },
  rfe: { group: "waiting", final: false },
  approved: { group: "approved", final: true },
  denied: { group: "denied", final: true },
  withdrawn: { group: "withdrawn", final: true },
  closed: { group: "closed", final: true },
  revoked: { group: "denied", final: true },
  rejected: { group: "denied", final: true },
  decided: { group: "other", final: true },
  "no-reading": { group: "other", final: false },
};

/** The sample's own name for a group where it differs: it files a title its reader doesn't know under "other". */
export const USCIS_SAMPLE_ALIAS: Readonly<Record<string, string>> = { other: "no-reading" };

const TITLE_KEY: ReadonlyMap<string, string> = new Map(
  USCIS_STATUS_GROUPS.flatMap((g) => g.titles.map((t) => [t.toLowerCase(), g.key] as const)),
);

/**
 * A USCIS title's group: the title's own group when the site's list names it, else the group the sample read
 * (`sampleGroup`), else "other". Titles match whatever their casing; USCIS prints a few two ways.
 */
export function uscisStatusGroup(
  title: string | null | undefined,
  sampleGroup?: string | null,
): { group: IndexGroup; final: boolean } {
  const byTitle = TITLE_KEY.get((title ?? "").trim().toLowerCase());
  const key = byTitle ?? USCIS_SAMPLE_ALIAS[sampleGroup ?? ""] ?? sampleGroup ?? "";
  return USCIS_KEY_GROUP[key] ?? { group: "other", final: false };
}
