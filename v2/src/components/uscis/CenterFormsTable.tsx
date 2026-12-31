"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { useState } from "react";

import { RecentSearchesField } from "@/components/search/RecentSearches";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagedTable } from "@/components/ui/paged-table";
import { FIELD_BOX } from "@/lib/fieldBox";
import { hasEveryWord } from "@/lib/fuzzy";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";

/** One form and category USCIS times at a center, beside the same one elsewhere and a year before. */
export interface CenterFormRow {
  key: string;
  form: string;
  /** The form's processing-times page, where it has one. */
  formHref: string | null;
  label: string;
  months: number | null;
  /** This center's figure as said ("8.5 months"), or USCIS's note where it prints none. */
  here: string;
  elsewhere: string;
  /** "down from 9.5 months in its October 20, 2025 posting"; null without a posting near a year back. */
  change: string | null;
  changeMonths: number | null;
}

/** `beside` adds what the other places post and the move over a year; without it, the form and its time alone. */
export function CenterFormsTable({ rows, label, beside = false }: { rows: readonly CenterFormRow[]; label: string; beside?: boolean }) {
  const [query, setQuery] = useState("");
  const shown = query.trim() ? rows.filter((r) => hasEveryWord(query, [`${r.form} ${r.label}`])) : rows;
  const cell = "py-2 pr-3 align-top";
  const wide = `${cell} hidden sm:table-cell`;
  return (
    <div className="mt-4">
      <RecentSearchesField record="filter" value={query} onRestore={setQuery} className="max-w-xs">
        <label className="block text-base font-semibold">
          Find a form{" "}
          <input type="search" autoComplete="off" value={query} maxLength={SEARCH_TEXT_MAX} onChange={(e) => setQuery(e.target.value)} placeholder="I-140, work permit" className={`mt-1 block w-full ${FIELD_BOX}`} />
        </label>
      </RecentSearchesField>{" "}
      {shown.length === 0 ? (
        <p className="mt-4 text-base" role="status">{`No form here matches "${query.trim()}".`}</p>
      ) : (
        <PagedTable
          className="mt-4"
          label={label}
          boxClassName="border-2 border-border"
          tableClassName="w-full border-collapse text-left text-base"
          headClassName="border-b-2 border-border"
          noun="forms and categories"
          columns={[
            { label: "Form", className: "p-2.5 font-semibold", keys: shown.map((r) => r.form) },
            { label: beside ? "Here" : "Posted time", className: "p-2.5 font-semibold", keys: shown.map((r) => r.months), descending: true },
            ...(beside
              ? [
                  { label: "At other places", className: "p-2.5 font-semibold", fold: true },
                  { label: "Over a year", className: "p-2.5 font-semibold", keys: shown.map((r) => r.changeMonths), descending: true, fold: true },
                ]
              : []),
          ]}
          rows={shown.map((r) => (
            <tr key={r.key} className="border-t-2 border-border">
              <th scope="row" className={`${cell} pl-2.5 font-normal`}>
                {r.formHref ? (
                  <IntentLink href={r.formHref} className="link inline-flex min-h-11 items-center font-mono font-bold">
                    <KeepWhole>{r.form}</KeepWhole>
                  </IntentLink>
                ) : (
                  <span className="font-mono font-bold">
                    <KeepWhole>{r.form}</KeepWhole>
                  </span>
                )}{" "}
                {/* A break after each slash keeps USCIS's long category words on a phone. */}
                <span className="block text-sm">{keepWhole(r.label.replaceAll("/", "/\u200B"))}</span>{" "}
                {beside ? (
                  <span className="mt-1 block text-sm text-muted-foreground sm:hidden">
                    {keepWhole(`At other places: ${r.elsewhere}.`)}
                    {r.change ? keepWhole(` Over a year: ${r.change}.`) : null}
                  </span>
                ) : null}
              </th>
              <td className={`${cell} whitespace-nowrap font-bold tabular-nums`}>{r.here}{" "}</td>
              {beside ? (
                <>
                  <td className={`${wide} text-sm`}>{keepWhole(r.elsewhere)}{" "}</td>
                  <td className={`${wide} text-sm`}>{r.change ?? "No posting a year back"}{" "}</td>
                </>
              ) : null}
            </tr>
          ))}
        />
      )}
    </div>
  );
}
