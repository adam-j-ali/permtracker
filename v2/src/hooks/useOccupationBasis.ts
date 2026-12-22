"use client";

import { useEffect, useState } from "react";

import { dataFetch } from "@/lib/net/dataFetch";
import type { Degree } from "@/lib/wageLevelEstimate";

export interface BasisRow {
  onetCode: string;
  title: string;
  jobZone: 1 | 2 | 3 | 4 | 5 | null;
  education: Degree | null;
  appendixA: boolean;
  usable: boolean;
}

export type Basis = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; soc: string; wageYear: number; rows: BasisRow[] };

/** DOL's Job Zone and usual education for the occupations under a job code (/api/occupation-basis); null reads nothing yet. */
export function useOccupationBasis(soc: string | null): Basis {
  const [basis, setBasis] = useState<Basis>({ kind: "loading" });
  useEffect(() => {
    if (!soc) return;
    let live = true;
    setBasis({ kind: "loading" });
    dataFetch(`/api/occupation-basis?soc=${encodeURIComponent(soc)}`)
      .then(async (r) => {
        const j = (await r.json().catch(() => null)) as { ok?: boolean; message?: string; soc?: string; wageYear?: number; occupations?: BasisRow[] } | null;
        if (!live) return;
        if (!r.ok || !j?.ok || !Array.isArray(j.occupations)) {
          setBasis({ kind: "error", message: j?.message ?? "DOL's occupation table couldn't be read just now." });
          return;
        }
        setBasis({ kind: "ready", soc: j.soc ?? soc, wageYear: j.wageYear ?? 0, rows: j.occupations });
      })
      .catch(() => live && setBasis({ kind: "error", message: "That didn't go through, which usually means the connection dropped." }));
    return () => {
      live = false;
    };
  }, [soc]);
  return basis;
}
