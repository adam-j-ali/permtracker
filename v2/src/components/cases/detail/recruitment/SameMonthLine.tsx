"use client";

import { useEffect, useState } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import { dataFetch } from "@/lib/net/dataFetch";
import { RECRUITMENT_MONTHS_URL, sameMonthWords, type RecruitmentMonth } from "@/lib/recruitmentMonths";

/**
 * How cases that recruited in the same month went, once a first step is on the case. The whole list is asked for, so
 * the case's own month never leaves the page. Nothing shows while it loads, or when it can't be read. `drawn`: the days
 * to filing are already drawn beside it, so only DOL's decisions are said.
 */
export function SameMonthLine({ began, drawn = false }: { began: string | null | undefined; drawn?: boolean }) {
  const [rows, setRows] = useState<readonly RecruitmentMonth[]>([]);
  const asked = Boolean(began);
  useEffect(() => {
    if (!asked) return;
    let live = true;
    dataFetch(RECRUITMENT_MONTHS_URL)
      .then(async (r) => {
        if (!r.ok) return;
        const body = (await r.json()) as { rows?: { values: RecruitmentMonth }[] };
        if (live) setRows((body.rows ?? []).map((x) => x.values));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [asked]);
  const said = sameMonthWords(began, rows);
  const line = said ? [drawn ? null : said.filed, said.certified].filter(Boolean).join(" ") : null;
  return line ? <p className="text-base leading-relaxed text-muted-foreground">{keepWhole(line)}</p> : null;
}
