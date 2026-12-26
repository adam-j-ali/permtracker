"use client";

/**
 * Find an immigration court or a judge by name, from the courts' and the judges' pages. The names come from the list
 * every search on the site uses (src/lib/search/courtPages.ts); a row opens its page. A plain GET form to the court
 * decisions' search, so it works before scripts run and with them off.
 */
import * as React from "react";
import { useRouter } from "next/navigation";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";

import { BOX_BUTTON, BOX_FIELD, BOX_INPUT, BOX_ROW } from "@/components/search/boxStyle";
import { RecentSearchesField } from "@/components/search/RecentSearches";
import { SuggestPanel, useSuggestKeys, type SuggestOption } from "@/components/search/SuggestList";
import { formatInt } from "@/lib/format";
import { pushWithProgress } from "@/lib/navigationProgress";
import { useCourtPages } from "@/lib/search/courtPageList";
import { courtPageNote, courtPagesFor, type CourtPage } from "@/lib/search/courtPages";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";
import { recordSearch } from "@/lib/search/recentSearches";

const DECISIONS = "/immigration-courts/explore";
const SHOWN = { court: 5, judge: 5 } as const;
const HEADING: Record<CourtPage["kind"], string> = { court: "Courts", judge: "Judges" };

export function CourtFindBox({ first }: { first: CourtPage["kind"] }) {
  const router = useRouter();
  const id = React.useId();
  const listId = `${id}-list`;
  const [words, setWords] = React.useState("");
  const [used, setUsed] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(false);
  const { list, failed, ready } = useCourtPages(used);

  const options = React.useMemo<SuggestOption[]>(() => {
    const found = courtPagesFor(words, list, SHOWN);
    return [...found.filter((p) => p.kind === first), ...found.filter((p) => p.kind !== first)].map((p) => ({
      id: p.href,
      group: HEADING[p.kind],
      label: p.name,
      note: courtPageNote(p, formatInt),
      href: p.href,
    }));
  }, [words, list, first]);
  const open = !dismissed && options.length > 0;
  const pick = (o: SuggestOption) => {
    setDismissed(true);
    if (!o.href) return;
    recordSearch({ label: o.label, href: o.href });
    pushWithProgress(router, o.href);
  };
  const keys = useSuggestKeys({ options, open, listId, onPick: pick, setDismissed, canReopen: words.trim().length > 1 });
  const none = used && ready && !failed && words.trim().length > 1 && options.length === 0;

  return (
    <form action={DECISIONS} method="get" role="search" aria-label="Find an immigration court or judge" className="mt-4">
      <label htmlFor={id} className="text-sm font-semibold">
        City, court or judge
      </label>{" "}
      <div className={`${BOX_ROW} mt-1.5`} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setDismissed(true)}>
        <RecentSearchesField record="submit" value={words} className={BOX_FIELD}>
          <input
            id={id}
            name="q"
            type="text"
            required
            maxLength={SEARCH_TEXT_MAX}
            autoComplete="off"
            enterKeyHint="search"
            placeholder={first === "court" ? "Try Miami" : "Try a last name"}
            value={words}
            onFocus={() => {
              setUsed(true);
              setDismissed(false);
            }}
            onChange={(e) => {
              setUsed(true);
              setDismissed(false);
              setWords(e.target.value);
            }}
            onKeyDown={keys.onKeyDown}
            className={BOX_INPUT}
            {...keys.input}
          />
          {open ? <SuggestPanel listId={listId} options={options} active={keys.active} onHover={keys.setActive} onPick={pick} /> : null}
        </RecentSearchesField>
        <button type="submit" className={BOX_BUTTON}>
          <MagnifyingGlassIcon aria-hidden="true" weight="bold" className="size-6" />
          <span className="sr-only">Search the court decisions</span>
        </button>
      </div>{" "}
      <div role="status">{none ? <p className="mt-2 text-base text-soft">No court or judge has that name. Check the spelling, or try the city.</p> : null}</div>
    </form>
  );
}
