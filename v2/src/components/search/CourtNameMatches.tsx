"use client";

import type { CourtNamesWire } from "./searchParts";
import { IntentLink } from "@/components/ui/intent-link";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { apiUrl } from "@/lib/search/address";
import type { NameDim } from "@/lib/search/courts";
import { EMPTY_QUERY } from "@/lib/search/query";

/** The kinds a search's words find by name, and how many of each the box shows. */
const SHOWN: { dim: NameDim; noun: string; max: number }[] = [
  { dim: "court", noun: "Immigration court", max: 3 },
  { dim: "judge", noun: "Immigration judge", max: 3 },
  { dim: "nationality", noun: "Nationality", max: 3 },
];

/**
 * The immigration courts and judges whose names hold a search's words (Dec 14 2026), under the box: each opens its own
 * page, or its decisions in this search, by year. Nationalities too where the search counts the court decisions; beside
 * DOL's cases a country's name is more likely a place.
 */
export function CourtNameMatches({
  words,
  nationalities = false,
  onPick,
}: {
  words: string;
  nationalities?: boolean;
  onPick: (dim: NameDim, code: string) => void;
}) {
  const asked = words.trim();
  const found = usePublicQuery<CourtNamesWire>(asked.length >= 2 ? apiUrl("court-names", { ...EMPTY_QUERY, text: asked }) : "skip");
  const rows = SHOWN.filter((s) => nationalities || s.dim !== "nationality").flatMap(({ dim, noun, max }) => (found.data?.names ?? []).filter((n) => n.dim === dim).slice(0, max).map((n) => ({ ...n, noun })));
  if (!rows.length) return null;
  return (
    <div className="mt-4">
      <p className="text-sm font-semibold">{nationalities ? `Courts, judges and nationalities named "${asked}"` : `Immigration courts and judges named "${asked}"`}</p>{" "}
      <ul className="mt-2 space-y-2">
        {rows.map((n) => (
          <li key={`${n.dim}:${n.code}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-2 border-border bg-card px-3 py-1">
            <span className="min-w-0 flex-1 text-base">
              {n.href ? (
                <IntentLink href={n.href} className="link inline-flex min-h-11 items-center">
                  {n.label}
                </IntentLink>
              ) : (
                <span className="inline-flex min-h-11 items-center">{n.label}</span>
              )}{" "}
              <span className="text-sm text-soft">{n.noun}</span>
            </span>{" "}
            <button
              type="button"
              onClick={() => onPick(n.dim, n.code)}
              className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>Decisions, year by year</span>{" "}
              <span className="sr-only">{`for ${n.label}`}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
