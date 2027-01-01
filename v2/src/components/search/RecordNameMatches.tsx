"use client";

import { useId, useState } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { useNameSuggestions } from "./DidYouMean";
import type { RecordListsWire } from "./searchParts";
import { IntentLink } from "@/components/ui/intent-link";
import { keepWhole } from "@/components/ui/keep-whole";
import { Skeleton } from "@/components/ui/skeleton";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { formatInt } from "@/lib/format";
import { hasEveryWord } from "@/lib/fuzzy";
import { recordSet } from "@/lib/search/records";
import type { NameSuggestion } from "@/lib/search/suggestTypes";
import { cn } from "@/lib/utils";

/** The room of one kind's names, kept while they're asked for (here, and from the first paint in MasterSearch). */
export const NAMES_ROOM = "mt-4 h-60 w-full sm:h-86";

/** How many names of each kind the box shows. */
const SHOWN = 3;

const BUTTON =
  "inline-flex min-h-11 items-center gap-1 text-left text-sm font-semibold underline underline-offset-4 hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

type Kind = "employer" | "attorney";
type OnRows = (setKey: string, slug: string, name: string) => void;

/**
 * The employers and law firms whose names hold a search's words (Dec 14 2026), under the box: each opens its own page,
 * its DOL cases in this search (an employer's email alert then follows them), or, behind one button, the lists of
 * records that hold it, each with its count: a list with nothing of it is never offered. The names come from the
 * site's name suggestions, which leave out any withheld at its owner's request.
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
  onCases: (kind: Kind, slug: string) => void;
  onRows: OnRows;
}) {
  const asked = words.trim();
  const on = asked.length >= 2;
  const employers = useNameSuggestions("employer", asked, on, 0);
  const firms = useNameSuggestions("attorney", asked, on, 0);
  const groups = [
    { ...namesFor(asked, employers.suggestions), noun: "Employers", kind: "employer" as const },
    { ...namesFor(asked, firms.suggestions), noun: "Law firms", kind: "attorney" as const },
  ];
  // Closest names are a guess, made only when no name of either kind holds the words.
  const held = groups.some((g) => g.how === "named");
  const shown = groups.filter((g) => g.names.length && (g.how === "named" || !held));
  // Most searches name an employer with a few spellings: that group's room is kept until both kinds have answered, so
  // the cases under it move once at most, and a law firm close to the words never stands in for the employer meant.
  if (on && !(employers.settled && firms.settled)) return <Skeleton className={NAMES_ROOM} />;
  if (!shown.length) return null;
  return (
    <div className="@container mt-4 space-y-4">
      {shown.map((g) => (
        <NameGroup key={`${g.kind} ${asked}`} title={`${g.noun} ${g.how} "${asked}"`} names={g.names} kind={g.kind} casesOn={casesOn} onCases={onCases} onRows={onRows} />
      ))}
    </div>
  );
}

/** The names that hold the words typed, or, when none does, the closest ones, said as that ("patni" isn't "Patrick"). */
function namesFor(asked: string, found: readonly NameSuggestion[]): { how: "named" | "closest to"; names: NameSuggestion[] } {
  const holding = found.filter((n) => hasEveryWord(asked, [n.name]));
  return holding.length ? { how: "named", names: holding.slice(0, SHOWN) } : { how: "closest to", names: found.slice(0, SHOWN) };
}

/** One kind's names: all of them on a wide screen; on a phone the first, with the others behind a button, so the cases stay near. */
function NameGroup({ title, names, ...row }: { title: string; names: NameSuggestion[]; kind: Kind; casesOn: boolean; onCases: (kind: Kind, slug: string) => void; onRows: OnRows }) {
  const [all, setAll] = useState(false);
  const more = names.length - 1;
  return (
    <div>
      <p className="text-sm font-semibold">{`${title}: their pages, cases and records`}</p>{" "}
      <ul className="mt-2 space-y-2">
        {names.map((n, i) => (
          <NameRow key={n.slug} name={n} className={i > 0 && !all ? "max-sm:hidden" : undefined} {...row} />
        ))}
      </ul>{" "}
      {more > 0 && !all ? (
        <button type="button" onClick={() => setAll(true)} className={cn(BUTTON, "sm:hidden")}>
          {more === 1 ? "Show 1 more name" : `Show ${more} more names`}
        </button>
      ) : null}
    </div>
  );
}

function NameRow({ kind, name: n, casesOn, onCases, onRows, className }: { kind: Kind; name: NameSuggestion; className?: string; casesOn: boolean; onCases: (kind: Kind, slug: string) => void; onRows: OnRows }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  return (
    <li className={cn("border-2 border-border bg-card px-3 py-1", className)}>
      <p className="flex flex-wrap items-baseline gap-x-3 text-base">
        <IntentLink href={n.href} className="link inline-flex min-h-11 items-center">
          {keepWhole(n.name)}
        </IntentLink>{" "}
        <span className="font-mono text-sm tabular-nums text-soft">{`${formatInt(n.cases)} ${n.cases === 1 ? "filing" : "filings"}`}</span>
      </p>{" "}
      <div className="flex flex-wrap gap-x-4">
        {casesOn ? (
          <button type="button" onClick={() => onCases(kind, n.slug)} className={BUTTON}>
            <span>{kind === "employer" ? "Its cases, with email alerts" : "Its cases"}</span>{" "}
            <span className="sr-only">{`for ${n.name}`}</span>
          </button>
        ) : null}{" "}
        <button type="button" aria-expanded={open} aria-controls={open ? listId : undefined} onClick={() => setOpen((o) => !o)} className={BUTTON}>
          <span>Other records of it</span>{" "}
          <span className="sr-only">{`for ${n.name}`}</span>
          <CaretDownIcon aria-hidden="true" weight="bold" className={"fold-caret size-4 shrink-0"} />
        </button>
      </div>{" "}
      {open ? <NameRecords id={listId} kind={kind} name={n} onRows={onRows} /> : null}
    </li>
  );
}

/** The lists holding one name, read when its button is pressed. */
function NameRecords({ id, kind, name, onRows }: { id: string; kind: Kind; name: NameSuggestion; onRows: OnRows }) {
  const family = kind === "employer" ? "employer" : "firm";
  const { data, failed, retry } = usePublicQuery<RecordListsWire>(`/api/search?${new URLSearchParams({ view: "record-lists", family, slug: name.slug })}`);
  const lists = (data?.lists ?? []).flatMap((l) => {
    const set = recordSet(l.key);
    return set ? [{ ...l, set }] : [];
  });
  return (
    <div id={id} aria-live="polite" className="border-t-2 border-border py-1">
      {failed ? (
        <p className="text-sm">
          Its records couldn&apos;t be read.{" "}
          <button type="button" onClick={retry} className={BUTTON}>
            Try again
          </button>
        </p>
      ) : !data ? (
        <p className="py-3 text-sm text-soft">Looking through the lists</p>
      ) : !lists.length ? (
        <p className="py-3 text-sm">None of our other lists hold this name.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-x-6 @2xl:grid-cols-2 [&>*]:min-w-0">
          {lists.map((l) => (
            <li key={l.key}>
              <button type="button" onClick={() => onRows(l.key, name.slug, name.name)} className={BUTTON}>
                {/* One run of text, so a wrapped name's count follows its last word instead of the button's far edge. The space sits
                    outside the count's own box, where a screen reader hears it. */}
                <span>
                  {keepWhole(l.set.label)}
                  {l.n !== null ? <>{"\u00a0"}<span className="font-mono font-normal tabular-nums text-soft">{formatInt(l.n)}</span></> : null}
                </span>{" "}
                <span className="sr-only">{`for ${name.name}`}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
