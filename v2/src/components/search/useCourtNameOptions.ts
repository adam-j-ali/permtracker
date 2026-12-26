"use client";

import { useMemo } from "react";

import type { SuggestOption } from "./SuggestList";
import type { CourtNamesWire } from "./searchParts";
import { useDebounce } from "@/hooks/useDebounce";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { apiUrl } from "@/lib/search/address";
import type { NameDim } from "@/lib/search/courts";
import { EMPTY_QUERY } from "@/lib/search/query";

/** The kinds of name the court decisions are counted by, and how many of each a list under the box shows. */
export const COURT_NAME_KINDS: readonly { dim: NameDim; heading: string; max: number }[] = [
  { dim: "court", heading: "Immigration courts", max: 3 },
  { dim: "judge", heading: "Immigration judges", max: 3 },
  { dim: "nationality", heading: "Nationalities", max: 3 },
];

/** A row's id holds what it picks: the dimension, then the code. */
export function courtNameOf(id: string): { dim: NameDim; code: string } | null {
  const kind = COURT_NAME_KINDS.find((k) => id.startsWith(`${k.dim}:`));
  return kind ? { dim: kind.dim, code: id.slice(kind.dim.length + 1) } : null;
}

/** The courts, judges and nationalities whose names hold what's typed in a box over the court decisions. */
export function useCourtNameOptions(text: string, enabled: boolean): { options: SuggestOption[]; looking: boolean; failed: boolean } {
  const typed = text.replace(/\s+/g, " ").trim();
  const settled = useDebounce(typed, 200);
  const asks = enabled && typed.length >= 2;
  const found = usePublicQuery<CourtNamesWire>(asks && settled.length >= 2 ? apiUrl("court-names", { ...EMPTY_QUERY, text: settled }) : "skip");
  const names = asks && settled === typed ? found.data?.names : undefined;
  const options = useMemo(
    () =>
      COURT_NAME_KINDS.flatMap(({ dim, heading, max }) =>
        (names ?? [])
          .filter((n) => n.dim === dim)
          .slice(0, max)
          .map((n): SuggestOption => ({ id: `${dim}:${n.code}`, group: heading, label: n.label })),
      ),
    [names],
  );
  return { options, looking: asks && !names && !found.failed, failed: asks && found.failed };
}
