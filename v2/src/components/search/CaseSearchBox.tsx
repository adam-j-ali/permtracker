"use client";

import { MoreText } from "@/components/data/MoreText";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useCyclingExample } from "@/hooks/useCyclingExample";
import { FIND_EXAMPLES } from "@/lib/search/findExamples";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";

import { RecentSearchesField } from "@/components/search/RecentSearches";
import { BOX_BUTTON, BOX_FIELD, BOX_INPUT, BOX_ROW } from "@/components/search/boxStyle";
import { SuggestPanel, useSuggestKeys, type SuggestOption } from "@/components/search/SuggestList";
import { courtNameOf, useCourtNameOptions } from "@/components/search/useCourtNameOptions";
import type { NameDim } from "@/lib/search/courts";
import { SEARCH_PATH, targetFor } from "@/lib/search/address";
import { namesHref, namesIn, onPasteLines } from "@/lib/search/nameList";
import { batchOf, NUMBERS_TEXT_MAX } from "@/lib/search/numbers";
import { TEXT_MAX } from "@/lib/search/query";
import { formText } from "@/lib/forms/formText";
import { trackSiteSearch } from "@/lib/funnelEvents";
import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";
import { SubmitSpinner } from "@/components/ui/submit-spinner";

/**
 * The master search's box: words, a number, or a list of numbers.
 *
 * A DOL case number opens that case's page, and a USCIS receipt the receipt lookup, at once: a number names one
 * case, and a list of one is a detour. Two or more case numbers, pasted in any shape, are one list to sort and filter
 * (src/lib/search/numbers.ts); the box holds a line as long as the longest list. Anything else is words, searched in
 * employers, job titles and law firms.
 *
 * A plain GET form to the search's own address, so it searches before the page's code has loaded and the address it
 * lands on can be shared. The box is read from the form at submit as well as from state, since a phone's autofill can
 * fill it without the event React listens for (formText).
 */
/** What the box says it searches, and the line under it, where a page doesn't name its own. */
export const BOX_LABEL = "Search by case number, employer, law firm or job title";
export const BOX_NOTE =
  "A case number opens its case, and a receipt number the USCIS lookup. Paste a list of case numbers, or of employers, to see them all at once.";

export function CaseSearchBox({
  value,
  onSearch,
  className,
  label = BOX_LABEL,
  note = BOX_NOTE,
  noteMore,
  action = SEARCH_PATH,
  examples = FIND_EXAMPLES,
  onCourtName,
}: {
  /** The words the search holds now. */
  value: string;
  onSearch: (words: string) => void;
  className?: string;
  /** What the box searches, in the page's own words ("Search wage requests by ..."). */
  label?: string;
  note?: string;
  /** The rest of the note, one tap away. */
  noteMore?: string;
  /** The page the form sends to before its code has loaded, and its recent searches open: the page the box is on. */
  action?: string;
  /** The examples the empty box goes through, where the page searches other things than the homepage's box. */
  examples?: readonly string[];
  /**
   * On a search of the immigration court decisions: the courts, judges and nationalities holding what's typed are listed
   * under the box, and this narrows the search to the one picked.
   */
  onCourtName?: (dim: NameDim, code: string) => void;
}) {
  const id = useId();
  const listId = `${id}-names`;
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);
  // The same examples as the homepage's box, held while the box is in use.
  const example = useCyclingExample(examples, focused || text !== "");
  // A new search from elsewhere (a chip removed, Back) shows its words.
  useEffect(() => setText(value), [value]);

  const typed = text.replace(/\s+/g, " ").trim();
  const [dismissed, setDismissed] = useState(false);
  const courtNames = useCourtNameOptions(text, onCourtName !== undefined && focused);
  const options = useMemo(
    (): SuggestOption[] => [{ id: "action", group: "", label: `Search for “${typed}”`, icon: MagnifyingGlassIcon, action: true }, ...courtNames.options],
    [typed, courtNames.options],
  );
  // Never over a search already made: only while its words are being typed.
  const open = onCourtName !== undefined && focused && !dismissed && typed.length >= 2 && typed !== value;
  const take = (o: SuggestOption) => {
    setDismissed(true);
    const name = courtNameOf(o.id);
    if (!name) {
      form.current?.requestSubmit();
      return;
    }
    setText("");
    onCourtName?.(name.dim, name.code);
  };
  const keys = useSuggestKeys({ options, open, listId, onPick: take, setDismissed, canReopen: typed.length >= 2 });

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setDismissed(true);
    const line = formText(e.currentTarget, "q", text).trim();
    // A list goes whole to the search, which reads it as one (parseSearch); its chip stands for it, so the box empties.
    const listed = batchOf(line) !== null;
    // A list of employer names: the route finds each one's page and opens the search of exactly those.
    if (!listed && namesIn(line)) {
      trackSiteSearch("case-search", "employer names");
      window.location.assign(namesHref(line));
      return;
    }
    const words = listed ? line : line.slice(0, TEXT_MAX);
    setText(listed ? "" : words);
    // Recorded by its shape only (a case number, a month, a name), never the words.
    if (words) trackSiteSearch("case-search", words);
    const target = listed ? null : targetFor(words);
    if (target) {
      window.location.assign(target);
      return;
    }
    onSearch(words);
  };

  return (
    <form ref={form} role="search" method="get" action={action} onSubmit={submit} className={cn("group/form object p-4 sm:p-6", className)}>
      <label htmlFor={id} className="font-heading text-xl font-bold leading-tight">
        {keepWhole(label)}
      </label>{" "}
      <p id={`${id}-note`} className="mt-1 text-sm leading-relaxed text-soft">
        {keepWhole(note)}
      </p>{" "}
      {noteMore ? (
        <MoreText gist="Email alerts, and pasting a list." size="sm">
          <p className="text-sm leading-relaxed text-soft">{keepWhole(noteMore)}</p>
        </MoreText>
      ) : null}{" "}
      <div className={cn(BOX_ROW, "mt-3")}>
        <RecentSearchesField
          record="submit"
          own="all"
          value={text}
          hrefFor={(q) => `${action}?q=${encodeURIComponent(q)}`}
          onRestore={(q) => {
            setText(q);
            onSearch(q);
          }}
          className={BOX_FIELD}
        >
          <input
            ref={input}
            id={id}
            name="q"
            type="search"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setDismissed(false);
            }}
            {...(onCourtName ? { ...keys.input, onKeyDown: keys.onKeyDown } : {})}
            onPaste={(e) => onPasteLines(e, setText)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            maxLength={NUMBERS_TEXT_MAX}
            autoComplete="off"
            enterKeyHint="search"
            aria-describedby={`${id}-note`}
            placeholder={example}
            className={BOX_INPUT}
          />{" "}
          {open ? (
            <SuggestPanel
              listId={listId}
              options={options}
              active={keys.active}
              onHover={keys.setActive}
              onPick={(o) => {
                take(o);
                // A pressed row is the end of typing: a phone's keyboard closes, so the answer shows.
                input.current?.blur();
              }}
              foot={courtNames.looking ? "Looking up names…" : courtNames.failed ? "Names couldn't be looked up just now. Search still reads them." : null}
            />
          ) : null}
        </RecentSearchesField>{" "}
        <button type="submit" className={cn(BOX_BUTTON, "max-sm:w-14 max-sm:px-0")}>
          <MagnifyingGlassIcon aria-hidden="true" className="size-6 group-data-[submitting]/form:hidden" weight="bold" />{" "}
          <SubmitSpinner size={24} />{" "}
          <span className="max-sm:sr-only">Search</span>
        </button>
      </div>{" "}
      {onCourtName ? (
        <span aria-live="polite" aria-atomic="true" className="sr-only">
          {open ? `${options.length} ${options.length === 1 ? "suggestion" : "suggestions"}.` : ""}
        </span>
      ) : null}
    </form>
  );
}
