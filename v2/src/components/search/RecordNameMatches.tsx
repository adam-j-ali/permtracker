"use client";

import { Fragment } from "react";

import { useNameSuggestions } from "./DidYouMean";
import { IntentLink } from "@/components/ui/intent-link";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { RECORD_SET_KEYS, recordSet, type RecordSet } from "@/lib/search/records";
import type { NameSuggestion } from "@/lib/search/suggestTypes";

/** The lists of records a page opens in, one button each, from its name under the box. */
const SETS_OF: Record<"employer" | "firm", RecordSet[]> = {
  employer: [],
  firm: [],
};
for (const k of RECORD_SET_KEYS) {
  const s = recordSet(k)!;
  // A list read by a page only through a full walk of its table isn't offered from a name (records.ts `lookup`).
  if (s.family && s.fields.some((f) => f.kind === "page") && s.lookup !== false) SETS_OF[s.family].push(s);
}

/** How many names of each kind the box shows. */
const SHOWN = 3;

const BUTTON =
  "inline-flex min-h-11 items-center text-left text-sm font-semibold underline underline-offset-4 hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The employers and law firms whose names hold a search's words (Dec 14 2026), under the box: each opens its own page,
 * its DOL cases in this search (an employer's email alert then follows them), or its rows in each list of records. The
 * names come from the site's name suggestions, which leave out any withheld at its owner's request.
 */
export function RecordNameMatches({
  words,
  casesOn,
  onCases,
  onRows,
}: {
  words: string;
  /** DOL's cases are listed: each name offers its own. */
  casesOn: boolean;
  onCases: (kind: "employer" | "attorney", slug: string) => void;
  onRows: (setKey: string, slug: string, name: string) => void;
}) {
  const asked = words.trim();
  const on = asked.length >= 2;
  const employers = useNameSuggestions("employer", asked, on);
  const firms = useNameSuggestions("attorney", asked, on);
  const groups: { title: string; kind: "employer" | "attorney"; sets: RecordSet[]; names: NameSuggestion[] }[] = [
    { title: `Employers named "${asked}"`, kind: "employer", sets: SETS_OF.employer, names: employers.suggestions.slice(0, SHOWN) },
    { title: `Law firms named "${asked}"`, kind: "attorney", sets: SETS_OF.firm, names: firms.suggestions.slice(0, SHOWN) },
  ];
  const shown = groups.filter((g) => g.names.length);
  if (!shown.length) return null;
  return (
    <div className="mt-4 space-y-4">
      {shown.map((g) => (
        <div key={g.kind}>
          <p className="text-sm font-semibold">{`${g.title}: their pages, cases and records`}</p>{" "}
          <ul className="mt-2 space-y-2">
            {g.names.map((n) => (
              <li key={n.slug} className="border-2 border-border bg-card px-3 py-1">
                <p className="flex flex-wrap items-baseline gap-x-3 text-base">
                  <IntentLink href={n.href} className="link inline-flex min-h-11 items-center">
                    {keepWhole(n.name)}
                  </IntentLink>{" "}
                  <span className="font-mono text-sm tabular-nums text-soft">{`${formatInt(n.cases)} ${n.cases === 1 ? "filing" : "filings"}`}</span>
                </p>{" "}
                <div className="flex flex-wrap gap-x-4">
                  {casesOn ? (
                    <button type="button" onClick={() => onCases(g.kind, n.slug)} className={BUTTON}>
                      <span>{g.kind === "employer" ? "Its cases, with email alerts" : "Its cases"}</span>{" "}
                      <span className="sr-only">{`for ${n.name}`}</span>
                    </button>
                  ) : null}{" "}
                  {g.sets
                    .filter((s) => (!s.publishedOnly || n.published) && (!s.unpublishedOnly || !n.published))
                    .map((s) => (
                      <Fragment key={s.key}>
                        <button type="button" onClick={() => onRows(s.key, n.slug, n.name)} className={BUTTON}>
                          <span>{keepWhole(s.label)}</span>{" "}
                          <span className="sr-only">{`for ${n.name}`}</span>
                        </button>{" "}
                      </Fragment>
                    ))}
                </div>{" "}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
