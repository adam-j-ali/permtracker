"use client";

import { useEffect, useId, useState } from "react";
import { useCyclingExample } from "@/hooks/useCyclingExample";
import { FIND_EXAMPLES } from "@/lib/search/findExamples";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";

import { RecentSearchesField } from "@/components/search/RecentSearches";
import { buttonVariants } from "@/components/ui/button";
import { SEARCH_PATH, targetFor } from "@/lib/search/address";
import { FIND_PATH } from "@/lib/search/address";
import { namesIn, onPasteLines } from "@/lib/search/nameList";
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
  action = SEARCH_PATH,
  examples = FIND_EXAMPLES,
}: {
  /** The words the search holds now. */
  value: string;
  onSearch: (words: string) => void;
  className?: string;
  /** What the box searches, in the page's own words ("Search wage requests by ..."). */
  label?: string;
  note?: string;
  /** The page the form sends to before its code has loaded, and its recent searches open: the page the box is on. */
  action?: string;
  /** The examples the empty box goes through, where the page searches other things than the homepage's box. */
  examples?: readonly string[];
}) {
  const id = useId();
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);
  // The same examples as the homepage's box, held while the box is in use.
  const example = useCyclingExample(examples, focused || text !== "");
  // A new search from elsewhere (a chip removed, Back) shows its words.
  useEffect(() => setText(value), [value]);

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const line = formText(e.currentTarget, "q", text).trim();
    // A list goes whole to the search, which reads it as one (parseSearch); its chip stands for it, so the box empties.
    const listed = batchOf(line) !== null;
    // A list of employer names: the route finds each one's page and opens the search of exactly those.
    if (!listed && namesIn(line)) {
      trackSiteSearch("case-search", "employer names");
      // A route's answer, never a page of its own, so the browser goes there itself.
      const list = `${FIND_PATH}?q=${encodeURIComponent(line)}`;
      window.location.assign(list);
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
    <form role="search" method="get" action={action} onSubmit={submit} className={cn("group/form object p-4 sm:p-6", className)}>
      <label htmlFor={id} className="font-heading text-xl font-bold leading-tight">
        {keepWhole(label)}
      </label>{" "}
      <p id={`${id}-note`} className="mt-1 text-sm leading-relaxed text-soft">
        {keepWhole(note)}
      </p>{" "}
      {/* On a phone the button sits under the box, so the box (and its example) has the whole width. */}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <RecentSearchesField
          record="submit"
          own="all"
          value={text}
          hrefFor={(q) => `${action}?q=${encodeURIComponent(q)}`}
          onRestore={(q) => {
            setText(q);
            onSearch(q);
          }}
          className="min-w-0 flex-1"
        >
          <input
            id={id}
            name="q"
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onPaste={(e) => onPasteLines(e, setText)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            maxLength={NUMBERS_TEXT_MAX}
            autoComplete="off"
            enterKeyHint="search"
            aria-describedby={`${id}-note`}
            placeholder={example}
            className="h-12 w-full min-w-0 border-2 border-input bg-card px-3 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </RecentSearchesField>{" "}
        <button type="submit" className={cn(buttonVariants({ size: "lg" }), "w-full shrink-0 sm:w-auto")}>
          <MagnifyingGlassIcon aria-hidden="true" className="size-5 group-data-[submitting]/form:hidden" weight="bold" />{" "}
          <SubmitSpinner size={20} />{" "}
          <span>Search</span>
        </button>
      </div>
    </form>
  );
}
