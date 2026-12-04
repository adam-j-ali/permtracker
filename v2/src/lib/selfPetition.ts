/**
 * The self-petition page's figures (/self-petition): the two employment green cards a person files for themselves,
 * with no employer and no PERM (the national interest waiver, EB-2 NIW, and extraordinary ability, EB-1A), beside the
 * advanced degree category that needs both, for contrast. From USCIS's own I-140 quarter (perm_docs['uscis_i140'],
 * scripts/ingest_uscis_i140.py) and people's reported cases (scripts/lib_reported_summary.py). Pure and tested.
 */
import { approvedShareOfDecisions } from "@convex/lib/approval";

import type { I140Summary } from "./reportedSummary";
import type { I140Subtype } from "./uscisI140Shape";

export interface SelfPetitionPath {
  /** USCIS's subtype code in its I-140 file. */
  code: "NIW" | "E11" | "E21";
  name: string;
  /** Filed by the person, with no employer and no PERM. */
  selfFiled: boolean;
  decided: number;
  approved: number;
  denied: number;
  pending: number;
  /** Approved over decided; null when the quarter decided none. */
  approvedShare: number | null;
}

const PATHS: readonly Pick<SelfPetitionPath, "code" | "name" | "selfFiled">[] = [
  { code: "NIW", name: "EB-2 national interest waiver", selfFiled: true },
  { code: "E11", name: "EB-1A extraordinary ability", selfFiled: true },
  { code: "E21", name: "EB-2 with PERM", selfFiled: false },
];

/** NIW, EB-1A and EB-2 with PERM, in that order, each that USCIS's file carries. */
export function selfPetitionPaths(subtypes: readonly I140Subtype[]): SelfPetitionPath[] {
  return PATHS.flatMap((p) => {
    const s = subtypes.find((x) => x.code === p.code);
    if (!s) return [];
    return [{ ...p, approved: s.approved, denied: s.denied, decided: s.approved + s.denied, pending: s.pending, approvedShare: approvedShareOfDecisions(s.approved, s.denied) }];
  });
}

/** The categories people file for themselves, as the reported cases name them (lib_reported_summary.SELF_PETITIONS). */
export const SELF_PETITION_CATEGORIES = ["EB-2 NIW", "EB-1A"] as const;

/** People's reported I-140s for the two self-petitions only. */
export function selfPetitionReports(rows: readonly I140Summary[]): I140Summary[] {
  return rows.filter((r) => (SELF_PETITION_CATEGORIES as readonly string[]).includes(r.category));
}
