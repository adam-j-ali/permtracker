"use client";

import { Fragment } from "react";

import { useNameSuggestions } from "./DidYouMean";
import { IntentLink } from "@/components/ui/intent-link";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { RECORD_SET_KEYS, recordSet, type RecordSet } from "@/lib/search/records";

/** The lists of records an employer's page opens in, one button each, from its name under the box. */
const SETS_OF: Record<"employer" | "firm", RecordSet[]> = {
  employer: [],
  firm: [],
};
for (const k of RECORD_SET_KEYS) {
  const s = recordSet(k)!;
  // A list read by a page only through a full walk of its table isn't offered from a name (records.ts `lookup`).
  if (s.fields.some((f) => f.kind === "page") && s.lookup !== false) SETS_OF[s.family].push(s);
}

/** How many names of each kind the box shows. */
const SHOWN = 3;

/**
 * The employers whose names hold a search's words (Dec 14 2026), under the box: each opens its own page, its DOL cases
 * in this search (which the email alert then follows), or its rows in each list of records.
 */
export function RecordNameMatches({
  words,
  casesOn,
  onCases,
  onRows,
}: {
  words: string;
  /** DOL's cases are listed: each employer offers its own. */
  casesOn: boolean;
  onCases: (slug: string) => void;
  onRows: (setKey: string, slug: string, name: string) => void;
}) {
  const asked = words.trim();
  const employers = useNameSuggestions("employer", asked, asked.length >= 2);
  const rows = employers.suggestions.slice(0, SHOWN);
  if (!rows.length) return null;
  const button =
    "inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <div className="mt-4">
      <p className="text-sm font-semibold">{`Employers named "${asked}": their pages, cases and records`}</p>{" "}
      <ul className="mt-2 space-y-2">
        {rows.map((n) => (
          <li key={n.slug} className="border-2 border-border bg-card px-3 py-1">
            <p className="flex flex-wrap items-baseline gap-x-3 text-base">
              <IntentLink href={n.href} className="link inline-flex min-h-11 items-center">
                {keepWhole(n.name)}
              </IntentLink>{" "}
              <span className="font-mono text-sm tabular-nums text-soft">{`${formatInt(n.cases)} ${n.cases === 1 ? "filing" : "filings"}`}</span>
            </p>{" "}
            <div className="flex flex-wrap gap-x-4">
              {casesOn ? (
                <button type="button" onClick={() => onCases(n.slug)} className={button}>
                  <span>Its cases, with email alerts</span>{" "}
                  <span className="sr-only">{`for ${n.name}`}</span>
                </button>
              ) : null}{" "}
              {SETS_OF.employer.filter((s) => !s.publishedOnly || n.published).map((s) => (
                <Fragment key={s.key}>
                  <button type="button" onClick={() => onRows(s.key, n.slug, n.name)} className={button}>
                    <span>{keepWhole(s.label)}</span>{" "}
                    <span className="sr-only">{`for ${n.name}`}</span>
                  </button>{" "}
                </Fragment>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
