"use client";

/**
 * The two parts of the edition dates page that answer a reader: whether USCIS takes the edition they hold, and every
 * form's newest edition in one table. The rule is src/lib/formEditions.ts; the rows are src/lib/formEditionRows.ts.
 */
import Link from "next/link";
import { useId, useMemo, useState, useSyncExternalStore } from "react";

import { RecentSearchesField } from "@/components/search/RecentSearches";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { PagedTable } from "@/components/ui/paged-table";
import { FoldedFigures } from "@/components/ui/phone-table";
import { formatAsOf } from "@/lib/dolFormat";
import { FIELD_BOX } from "@/lib/fieldBox";
import type { FormEditionRow } from "@/lib/formEditionRows";
import { editionIso, editionLine, editionVerdict, formAnchor, readEditionDate, type EditionVerdict } from "@/lib/formEditions";
import { hasEveryWord } from "@/lib/fuzzy";
import { easternDay } from "@/lib/time";
import { cn } from "@/lib/utils";

const TONE: Record<EditionVerdict["tone"], string> = {
  yes: "border-data-good text-data-good-ink",
  no: "border-data-bad text-data-bad-ink",
  unknown: "border-data-warn text-data-warn-ink",
};

const subscribeHash = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};
/** The form the address names (#i-130), "" on the server and where it names none. */
const useHashForm = () => useSyncExternalStore(subscribeHash, () => window.location.hash.slice(1).toLowerCase(), () => "");

function FormLinks({ row }: { row: FormEditionRow }) {
  return (
    <>
      {row.href ? (
        <Link href={row.href} className="link inline-flex min-h-11 items-center">
          <KeepWhole>{`About the ${row.form}`}</KeepWhole>
        </Link>
      ) : null}{" "}
      <NewTabLink href={row.uscis} className="min-h-11">
        <KeepWhole>{`USCIS on the ${row.form}`}</KeepWhole>
      </NewTabLink>
    </>
  );
}

export function EditionCheck({ rows }: { rows: readonly FormEditionRow[] }) {
  const id = useId();
  const hashForm = useHashForm();
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const options = useMemo(
    () => [...rows].sort((a, b) => a.form.localeCompare(b.form, "en-US", { numeric: true })),
    [rows],
  );
  const anchor = picked ?? hashForm;
  const row = rows.find((r) => formAnchor(r.form) === anchor) ?? null;
  const held = readEditionDate(typed);
  // The Eastern day in the reader's browser: the page may have been built before a form's cut-over day.
  const verdict = row && held ? editionVerdict(held, row, easternDay()) : null;
  const line = row && row.printed && row.only ? editionLine({ edition: row.printed, only_from: row.only.from, until: row.only.until, until_prior: row.only.until_prior }, easternDay()) : null;
  return (
    <div className="mt-6 max-w-2xl">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        <label className="flex flex-col gap-1">
          <span className="text-base font-bold">Your form</span>{" "}
          <select
            value={row ? anchor : ""}
            onChange={(e) => setPicked(e.target.value)}
            className={cn(FIELD_BOX, "w-full")}
          >
            <option value="">Pick a form</option>
            {options.map((r) => (
              <option key={r.form} value={formAnchor(r.form)}>
                {r.name ? `${r.form}, ${r.name}` : r.form}
              </option>
            ))}
          </select>
        </label>{" "}
        <label className="flex flex-col gap-1">
          <span className="text-base font-bold">Edition date on your copy</span>{" "}
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={10}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="mm/dd/yy"
            aria-describedby={`${id}-hint`}
            className={cn(FIELD_BOX, "w-full font-mono")}
          />
        </label>
      </div>{" "}
      <p id={`${id}-hint`} className="mt-2 text-sm text-muted-foreground">
        It&apos;s printed at the foot of each page, as mm/dd/yy.
      </p>{" "}
      <div role="status" className="mt-4">
        {verdict ? (
          <div className={cn("border-l-8 bg-card px-4 py-3", TONE[verdict.tone])}>
            <p className="font-heading text-2xl font-bold">{verdict.head}</p>{" "}
            <p className="mt-1 text-lg leading-snug text-foreground">{keepWhole(verdict.body)}</p>
          </div>
        ) : row ? (
          <p className="text-lg leading-snug">
            {row.printed
              ? keepWhole(line ?? `The newest ${row.form} edition we've read is ${row.printed}.`)
              : keepWhole("USCIS posted a newer edition and we couldn't read its date. Check its page.")}
            {typed && !held ? " Type the date as mm/dd/yy." : ""}
          </p>
        ) : null}{" "}
      </div>{" "}
      {row ? (
        <p className="mt-2 flex flex-wrap gap-x-5 text-base">
          <FormLinks row={row} />
        </p>
      ) : null}
    </div>
  );
}

const dayWords = (row: FormEditionRow) =>
  row.changed ? `USCIS posted ${formatAsOf(row.changed)}` : `Read ${formatAsOf(row.read)}`;

export function EditionTable({ rows }: { rows: readonly FormEditionRow[] }) {
  const id = useId();
  const [query, setQuery] = useState("");
  const q = query.trim();
  const found = useMemo(() => (q ? rows.filter((r) => hasEveryWord(q, [`${r.form} ${r.name} ${r.printed ?? ""}`])) : rows), [q, rows]);
  return (
    <div>
      <RecentSearchesField record="filter" value={query} onRestore={setQuery} className="max-w-xl">
        <label className="flex min-h-11 w-full items-center gap-2 border-2 border-input bg-card px-3 shadow-hard-sm focus-within:ring-2 focus-within:ring-ring">
          <span className="shrink-0 text-sm font-bold text-muted-foreground">Find a form</span>{" "}
          <input
            type="search"
            autoComplete="off"
            value={query}
            maxLength={80}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="I-130 or naturalization"
            aria-describedby={`${id}-count`}
            className="min-h-11 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
        </label>
      </RecentSearchesField>{" "}
      <p id={`${id}-count`} role="status" className="mt-2 text-sm text-muted-foreground">
        {q ? `${found.length} of ${rows.length} forms match` : `All ${rows.length} forms`}
      </p>{" "}
      {found.length > 0 ? (
        <PagedTable
          key={q}
          label="Every form's edition date"
          className="mt-4"
          tableClassName="w-full text-left text-base"
          caption={<caption className="sr-only">Each USCIS form&apos;s newest edition date, and the day it takes only that one{" "}</caption>}
          headClassName="border-b-2 border-border"
          noun="forms"
          columns={[
            { label: "Form", className: "py-2 pr-3 font-bold", keys: found.map((r) => r.form) },
            { label: "Edition", className: "w-24 py-2 pr-3 font-bold", keys: found.map((r) => (r.printed ? editionIso(r.printed) : null)), date: true, descending: true },
            { label: "Only this one from", className: "w-40 py-2 pr-3 font-bold", keys: found.map((r) => r.only?.from ?? null), date: true, descending: true, fold: true },
            { label: "Newest change", className: "w-44 py-2 font-bold", keys: found.map((r) => r.changed), date: true, descending: true, fold: true },
          ]}
          rows={found.map((r) => {
            const from = r.only ? formatAsOf(r.only.from) : null;
            return (
              <tr key={r.form} className="border-b border-border align-top">
                <th scope="row" className="py-2 pr-3 font-normal">
                  <b className="text-lg">{keepWhole(r.form)}</b>{" "}
                  <span className="block">{keepWhole(r.name)}</span>{" "}
                  <span className="flex flex-wrap gap-x-4 text-sm">
                    <FormLinks row={r} />
                  </span>
                  <FoldedFigures items={[{ key: "from", label: "Only this one from", value: from }, { key: "day", label: "Newest change", value: dayWords(r) }]} />
                </th>
                <td className="py-2 pr-3 font-mono font-bold tabular-nums">{r.printed ?? "Unread"}{" "}</td>
                <td className="hidden py-2 pr-3 sm:table-cell">{from ?? "No day named"}{" "}</td>
                <td className="hidden py-2 sm:table-cell">{dayWords(r)}{" "}</td>
              </tr>
            );
          })}
        />
      ) : null}
    </div>
  );
}
