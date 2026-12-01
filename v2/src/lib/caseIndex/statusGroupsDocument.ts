/**
 * scripts/data/status_groups.json, built from the TypeScript that owns the rule, so the Python builder keeps no copy.
 *
 * Owns: the document's shape and the vocabulary it lists: every DOL word the site's dictionary, the sweeps' final
 * sets and DOL's own files use, by program, each with its group and whether it's final, and every USCIS title with
 * its group. The rule itself is CASE_STATUS_TINT_RULES and USCIS_STATUS_GROUPS; statusGroupsDocument.test.ts fails
 * when the file on disk differs from what this builds, and writes it when WRITE_STATUS_GROUPS=1.
 *
 * Server and test only: it reads the sweeps' final sets from the database modules.
 */
import "server-only";

import { allStatusMeanings } from "@/lib/permStatus";
import { CASE_STATUS_TINT_FALLBACK, CASE_STATUS_TINT_RULES } from "@/lib/statusTone";
import { LCA_STATUSES, PWD_STATUSES, SEASONAL_STATUSES } from "@/lib/statusDictionary";
import { USCIS_STATUS_GROUPS } from "@/lib/uscis/statusGroups";
import { canonicalStatus } from "@/lib/caseStatusVocabulary";
import { FINAL_STATUSES as PERM_FINAL_STATUSES } from "@/lib/db/caseDiscovery";
import { LCA_FINAL_STATUSES } from "@/lib/db/lcaCases";
import { PWD_FINAL_STATUSES } from "@/lib/db/pwdCases";
import { SEASONAL_FINAL_STATUSES } from "@/lib/db/seasonalCases";
import {
  FINAL_GROUPS,
  INDEX_GROUPS,
  TINT_GROUP,
  USCIS_KEY_GROUP,
  USCIS_SAMPLE_ALIAS,
  dolStatusGroup,
  type IndexGroup,
} from "./statusGroups";

export type DolProgram = "perm" | "pwd" | "lca" | "seasonal";

/**
 * The words DOL's quarterly files print, by the program whose file it is, read off every table with a loose index
 * scan on Dec 1 2026 (perm_cases and perm_cases_history store PERM's three in lower case). A file holds decided cases,
 * so each is final unless its group says otherwise: the older LCA file carries one case still in review. A word the
 * builder meets that isn't here is classified by the same rules and named in its run's note.
 */
export const DOL_FILE_WORDS: Readonly<Record<DolProgram, readonly string[]>> = {
  perm: ["CERTIFIED", "DENIED", "WITHDRAWN"],
  pwd: [
    "CENTER DIRECTOR REVIEW AFFIRMED DETERMINATION",
    "CENTER DIRECTOR REVIEW MODIFIED DETERMINATION",
    "DETERMINATION ISSUED",
    "REDETERMINATION AFFIRMED",
    "REDETERMINATION MODIFIED",
    "WITHDRAWN",
  ],
  lca: [
    "CERTIFIED",
    "CERTIFIED - WITHDRAWN",
    "DENIED",
    "INVALIDATED",
    "PENDING QUALITY AND COMPLIANCE REVIEW - UNASSIGNED",
    "REJECTED",
    "WITHDRAWN",
  ],
  seasonal: [
    "DETERMINATION ISSUED - CERTIFICATION",
    "DETERMINATION ISSUED - CERTIFICATION (EXPIRED)",
    "DETERMINATION ISSUED - CERTIFICATION (RETURNED)",
    "DETERMINATION ISSUED - DENIED",
    "DETERMINATION ISSUED - PARTIAL CERTIFICATION",
    "DETERMINATION ISSUED - PARTIAL CERTIFICATION (EXPIRED)",
    "DETERMINATION ISSUED - PARTIAL CERTIFICATION (RETURNED)",
    "DETERMINATION ISSUED - REJECTED",
    "DETERMINATION ISSUED - WITHDRAWN",
    "WITHDRAWN",
  ],
};

/**
 * DOL's live words the dictionary doesn't describe yet, as the sweeps stored them on Dec 1 2026 (the same scan).
 * Listed so the document covers every word the index will hold.
 */
export const DOL_LIVE_WORDS_UNDESCRIBED: Readonly<Record<DolProgram, readonly string[]>> = {
  perm: ["RECONSIDERATION APPEALS - RFI ISSUED"],
  pwd: [],
  lca: [],
  seasonal: [],
};

/** Each program's final set: the sweeps' own, which decide `is_final` on the live tables. */
export const DOL_FINAL_SETS: Readonly<Record<DolProgram, ReadonlySet<string>>> = {
  perm: PERM_FINAL_STATUSES,
  pwd: PWD_FINAL_STATUSES,
  lca: LCA_FINAL_STATUSES,
  seasonal: SEASONAL_FINAL_STATUSES,
};

/** Every DOL word the site knows for a program: the dictionary's, the final set's, the files' and the rest seen live. */
export function dolWords(program: DolProgram): string[] {
  const dictionary: readonly { status: string }[] =
    program === "perm" ? allStatusMeanings() : program === "pwd" ? PWD_STATUSES : program === "lca" ? LCA_STATUSES : SEASONAL_STATUSES;
  const all = [
    ...dictionary.map((e) => e.status),
    ...DOL_FINAL_SETS[program],
    ...DOL_FILE_WORDS[program],
    ...DOL_LIVE_WORDS_UNDESCRIBED[program],
  ];
  return [...new Set(all.map(canonicalStatus))].sort();
}

/** Whether a word is final for a program: in the sweep's final set, or a file's word in a decided group. */
export function dolWordFinal(program: DolProgram, word: string): boolean {
  const w = canonicalStatus(word);
  if ([...DOL_FINAL_SETS[program]].some((s) => canonicalStatus(s) === w)) return true;
  const fromFile = DOL_FILE_WORDS[program].some((s) => canonicalStatus(s) === w);
  return fromFile && FINAL_GROUPS.has(dolStatusGroup(w));
}

export interface StatusGroupsDocument {
  about: string;
  groups: readonly IndexGroup[];
  final_groups: IndexGroup[];
  dol: {
    rules: { pattern: string; tint: string }[];
    fallback_tint: string;
    empty_group: IndexGroup;
    tint_group: Record<string, IndexGroup>;
    words: Record<DolProgram, Record<string, { group: IndexGroup; final: boolean }>>;
  };
  uscis: {
    key_group: Record<string, { group: IndexGroup; final: boolean }>;
    sample_alias: Record<string, string>;
    titles: Record<string, string>;
  };
}

export const ABOUT =
  "GENERATED by src/lib/caseIndex/statusGroupsDocument.ts from src/lib/statusTone.ts (CASE_STATUS_TINT_RULES) and " +
  "src/lib/uscis/statusGroups.ts; do not edit by hand. Rewrite: WRITE_STATUS_GROUPS=1 pnpm vitest run " +
  "src/lib/caseIndex/statusGroupsDocument.test.ts. The case index's status groups: a DOL word is upper-cased with its " +
  "spaces collapsed, then dol.rules are tried in order (first match gives the tint, none gives fallback_tint, an " +
  "empty word is empty_group) and tint_group names its group. A USCIS title (any casing) is looked up in " +
  "uscis.titles, else the sample's own group (through sample_alias), and key_group names its group and whether it's " +
  "final. dol.words lists every word the site knows by program, as the parity cases scripts/test_status_groups.py " +
  "holds the Python reader to.";

export function statusGroupsDocument(): StatusGroupsDocument {
  const programs: DolProgram[] = ["perm", "pwd", "lca", "seasonal"];
  const words = Object.fromEntries(
    programs.map((p) => [
      p,
      Object.fromEntries(dolWords(p).map((w) => [w, { group: dolStatusGroup(w), final: dolWordFinal(p, w) }])),
    ]),
  ) as StatusGroupsDocument["dol"]["words"];
  const titles = Object.fromEntries(
    USCIS_STATUS_GROUPS.flatMap((g) => g.titles.map((t) => [t, g.key] as const)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
  return {
    about: ABOUT,
    groups: INDEX_GROUPS,
    final_groups: INDEX_GROUPS.filter((g) => FINAL_GROUPS.has(g)),
    dol: {
      rules: CASE_STATUS_TINT_RULES.map((r) => ({ pattern: r.re.source, tint: r.tint })),
      fallback_tint: CASE_STATUS_TINT_FALLBACK,
      empty_group: "other",
      tint_group: { ...TINT_GROUP },
      words,
    },
    uscis: { key_group: { ...USCIS_KEY_GROUP }, sample_alias: { ...USCIS_SAMPLE_ALIAS }, titles },
  };
}
