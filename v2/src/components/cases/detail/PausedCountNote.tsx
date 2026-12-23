"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";

import { greenCardPathOf, type GreenCardFields } from "@convex/lib/perm/greenCard";
import { SEVENTY_FIVE } from "@/lib/consular/facts";
import { PAUSED_KEY_BY_CODE, pausedLine, type PausedCounts } from "@/lib/consular/pausedCounts";
import { cn } from "@/lib/utils";

/**
 * State's newest monthly count of immigrant visas for the case's country, on a case through a consulate whose country
 * (the one it's charged to, else the country of birth: how State counts) is one of the 75. Nothing otherwise, and
 * nothing until a month is posted or when the counts can't be read. Every consular case asks for the same answer.
 */
export function PausedCountNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const consular = greenCardPathOf(caseData as GreenCardFields) === "consular";
  const [counts, setCounts] = useState<PausedCounts | null>(null);
  useEffect(() => {
    if (!consular) return;
    let live = true;
    fetch("/api/consular-paused-counts")
      .then((r) => (r.ok ? (r.json() as Promise<{ counts: PausedCounts | null }>) : null))
      .then((body) => {
        if (live) setCounts(body?.counts ?? null);
      })
      .catch(() => {
        // The line is extra: a failed read leaves it off.
      });
    return () => {
      live = false;
    };
  }, [consular]);

  const code = String(caseData.chargeabilityCountry || caseData.countryOfBirth || "").toUpperCase();
  const key = PAUSED_KEY_BY_CODE[code];
  const name = SEVENTY_FIVE.countries.find(([, k]) => k === key)?.[0];
  const line = consular && counts && key && name ? pausedLine(counts, key, name) : null;
  if (!line) return null;
  return (
    <p className={cn("text-base", className)}>
      <span data-private>{line}</span>{" "}
      <Link href="/visa-issuances" className="link inline-flex min-h-11 items-center font-semibold">
        Visas issued abroad, by country
      </Link>
    </p>
  );
}
