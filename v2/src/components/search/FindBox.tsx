"use client";

/**
 * The homepage's one box (U1, Dec 2026): a case number, a USCIS receipt, an employer, a
 * law firm or a job, in one line.
 *
 * A PLAIN GET FORM TO /find. The route reads the line and answers with the page for it (src/app/find/route.ts), so the
 * box works before scripts run and with them off, and a search made here is a link anyone can share. It takes a pasted
 * list of case numbers too (Dec 2 2026), so it holds a line as long as the longest list (NUMBERS_TEXT_MAX); the route
 * cuts the words to the search's own cap.
 *
 * WHAT SCRIPTS ADD. Suggestions as someone types, grouped by kind: first the row Enter takes (the case, the receipt,
 * or the search of the words), then this visitor's recent searches that hold the words, then employers, law firms and
 * jobs whose names hold them (the name lookup the palette asks, src/lib/search/nameLookup.ts), and "did you mean" when
 * none do. A line that asks a question the site answers says that question back, as the row Enter takes
 * (src/lib/search/questions.ts, loaded once the box is in use), and one that is a consulate or a country says so
 * (src/lib/consular/postNamed.ts, loaded with it). The words go nowhere else until Search is pressed. The list is an ARIA combobox: the arrows move through it,
 * Enter opens the row they're on, Escape closes it, and focus stays in the box. With nothing typed, the box offers
 * the recent searches themselves (RecentSearchesField), kept only in this browser.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CircleNotchIcon,
  ClockCounterClockwiseIcon,
  FileTextIcon,
  GlobeIcon,
  MagnifyingGlassIcon,
  QuestionIcon,
} from "@phosphor-icons/react";

import { BOX_BUTTON, BOX_FIELD, BOX_INPUT, BOX_ROW } from "@/components/search/boxStyle";
import { RecentSearchesField, useRecentSearches } from "@/components/search/RecentSearches";
import { useNameSuggestions } from "@/components/search/DidYouMean";
import { SuggestPanel, useSuggestKeys, type SuggestOption } from "@/components/search/SuggestList";
import { useClearanceFor } from "@/hooks/useClearanceFor";
import { useIsMobile } from "@/hooks/useIsMobile";
import { useCyclingExample } from "@/hooks/useCyclingExample";
import { trackLookup, trackQuestionOpened, trackSearchResultClicked } from "@/lib/funnelEvents";
import { formatInt } from "@/lib/format";
import { hasEveryWord, normalizeText } from "@/lib/fuzzy";
import { FIND_PATH } from "@/lib/search/paths";
import { useCourtPages } from "@/lib/search/courtPageList";
import { courtPageNote, courtPagesFor, readCourtLine } from "@/lib/search/courtPages";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";
import { lookupNames, type KindMatches } from "@/lib/search/nameLookup";
import { namesIn, onPasteLines } from "@/lib/search/nameList";
import { batchOf, NUMBERS_TEXT_MAX } from "@/lib/search/numbers";
import { idOf, targetFor } from "@/lib/search/target";
import { FILINGS_FROM } from "@/lib/filingDay";
import { readQuery } from "@/lib/universalQuery";
import { easternDay } from "@convex/lib/time";
import { shortDate } from "@convex/lib/months";
import { recordSearch } from "@/lib/search/recentSearches";
import { KIND_NOUN } from "@/lib/search/suggestTypes";
import { readTyped, type TypedKind } from "@/lib/search/typedKind";
import { readLineWords } from "@/lib/search/lineWords";
import { looksLikeReceipt } from "@/lib/uscis/receipt";
import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";
import { pushWithProgress } from "@/lib/navigationProgress";

/** The box's label, everywhere it's named. */
export const FIND_LABEL = "Case number, receipt, employer or question";

/**
 * The things most people type, named under the field. Pressing one says what that number looks like and where it's
 * printed; typing lights the one it was read as. The first word stands alone where the box is narrow.
 */
const KINDS: readonly { key: TypedKind | "employer"; word: string; rest: string; example: string; where: string }[] = [
  { key: "perm", word: "PERM", rest: " case", example: "G-100-26…", where: "It starts with G-100, on the ETA-9089 receipt." },
  { key: "receipt", word: "USCIS", rest: " receipt", example: "IOE09…", where: "Three letters and ten digits, on every I-797 notice." },
  { key: "wage", word: "Wage", rest: " request", example: "P-100-26…", where: "It starts with P-100, on Form ETA-9141." },
  { key: "employer", word: "Employer", rest: "", example: "Microsoft", where: "Any part of the company's name works." },
];
/** What the browser says when Search is pressed with nothing typed. */
const EMPTY_PRESS = "Type a case number, a receipt or a name first.";

/** Names asked of each kind, and how many of each the list shows. */
const PER_KIND = 4;
/** Rows of each kind the list shows; fewer on a phone, so the list stays above the keyboard's fold. */
const SHOWN = {
  wide: { recent: 3, employer: 4, attorney: 2, occupation: 2, court: 2, judge: 2, guess: 3 },
  phone: { recent: 2, employer: 3, attorney: 2, occupation: 2, court: 2, judge: 2, guess: 2 },
} as const;
const DEBOUNCE_MS = 200;

/** The headings of the names the lookup finds, as the list writes them. */
const NAME_GROUPS: ReadonlySet<string> = new Set(["Employers", "Law firms", "Jobs"]);

/** Three letters and a digit: how a USCIS receipt starts (IOE0...), never how a name does. */
const RECEIPT_START = /^[a-z]{3}[\s-]*\d/i;

const filings = (n: number) => `${formatInt(n)} ${n === 1 ? "filing" : "filings"}`;

/** Two letters or more, and more letters than digits: a name, not a number being typed. */
function nameLike(text: string): boolean {
  const letters = (text.match(/[A-Za-z]/g) ?? []).length;
  return letters >= 2 && letters > (text.match(/\d/g) ?? []).length;
}

export interface FindBoxProps {
  className?: string;
  /** Which page's box sent the lookup, for the funnel's lookup event. */
  source?: string;
  /** Words in the empty box; never a whole example number (one read as already typed). */
  placeholder?: string;
  /**
   * Examples the empty box goes through while nobody is using it (useCyclingExample), in place of `placeholder`; the
   * same rule: never a whole example number.
   */
  examples?: readonly string[];
  /** Words already in the box: the 404 page's, from the address that missed. */
  initialValue?: string;
}

const NO_EXAMPLES: readonly string[] = [];

export function FindBox({ className, source, placeholder, examples, initialValue = "" }: FindBoxProps) {
  const router = useRouter();
  const inputId = React.useId();
  const listId = React.useId();
  const lineId = React.useId();
  const formRef = React.useRef<HTMLFormElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [value, setValue] = React.useState(initialValue);
  const [focused, setFocused] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(false);
  const [picked, setPicked] = React.useState<(typeof KINDS)[number] | null>(null);
  // Held while the box is in use, so the example never changes under the reader's eyes.
  const example = useCyclingExample(examples ?? NO_EXAMPLES, focused || value !== "");

  const typed = value.replace(/\s+/g, " ").trim();
  const record = idOf(typed);
  const recordHref = record ? targetFor(typed) : null;
  // A pasted list of case numbers: the route sends it to the search as one list (src/lib/search/numbers.ts).
  const listed = record ? 0 : (batchOf(typed)?.length ?? 0);
  // A receipt being typed (three letters, then its digits) is never sent to the name lookup, even its first digits.
  const receiptish = !record && (looksLikeReceipt(typed) || RECEIPT_START.test(typed));
  // The questions' and the consulates' lists stay out of the page's own scripts: they load when the box is first used.
  const [questions, setQuestions] = React.useState<typeof import("@/lib/search/questions") | null>(null);
  React.useEffect(() => {
    if (!focused || questions) return;
    let cancelled = false;
    // A list that can't load leaves the plain search, which the route still reads as a question.
    import("@/lib/search/questions").then((m) => { if (!cancelled) setQuestions(m); }, () => {});
    return () => {
      cancelled = true;
    };
  }, [focused, questions]);
  const [consular, setConsular] = React.useState<typeof import("@/lib/consular/postNamed") | null>(null);
  React.useEffect(() => {
    if (!focused || consular) return;
    let cancelled = false;
    import("@/lib/consular/postNamed").then((m) => { if (!cancelled) setConsular(m); }, () => {});
    return () => {
      cancelled = true;
    };
  }, [focused, consular]);
  const asked = !record && !listed && typed.length >= 4 ? (questions?.questionFor(typed) ?? null) : null;
  const asQuestion = asked !== null && questions!.readsAsQuestion(typed);
  // A whole day the site has a page for ("Jul 16 2026", "7/16/2026").
  const dayRead = typed ? readQuery(typed, easternDay()) : null;
  const dayValue = dayRead?.kind === "date" ? dayRead.value : null;
  const dayHref = dayRead?.kind === "date" ? dayRead.href : null;
  const filedOn = dayValue && dayHref ? dayValue : null;

  // The whole line is a consulate's city or a country: the route opens its page.
  const consulates = React.useMemo(() => {
    const named = record || listed || asQuestion || filedOn ? null : consular?.postsNamed(typed);
    return named?.whole ? named : null;
  }, [record, listed, asQuestion, filedOn, consular, typed]);

  // The words a name can be (none in a question): the times, programs and outcomes taken out, any state left in, as the route reads them.
  const rest = record || listed || asQuestion ? "" : readLineWords(typed, { states: false }).rest;
  const words = !receiptish && !filedOn && !namesIn(typed) && nameLike(typed) ? rest.slice(0, SEARCH_TEXT_MAX) : "";
  const asking = words.length >= 2;

  // The name lookup sits behind Cloudflare's browser check: a box in use gets its clearance while the reader types.
  useClearanceFor(focused ? "/api/perm-entities/employer" : null);

  const [answer, setAnswer] = React.useState<{ for: string; kinds: KindMatches[] } | null>(null);
  React.useEffect(() => {
    if (!asking) return;
    let cancelled = false;
    const t = setTimeout(() => {
      void lookupNames(words, PER_KIND).then((kinds) => {
        if (!cancelled) setAnswer({ for: words, kinds });
      });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [asking, words]);
  const kinds = asking && answer?.for === words ? answer.kinds : null;
  // The immigration courts and judges, read once someone types a name; a list that can't load leaves the other names.
  const { list: courtPages } = useCourtPages(asking);
  const found = kinds ? kinds.reduce((n, k) => n + k.rows.length, 0) : 0;
  const allFailed = kinds !== null && kinds.every((k) => k.failed);
  // "Did you mean" only once the lookup has answered with no name at all.
  const guess = useNameSuggestions("all", words, kinds !== null && !allFailed && found === 0 && words.length >= 3);

  // What the typed words are so far: said over the field, and lit under it.
  const reading = listed || filedOn ? null : readTyped(typed);
  const lit = reading ? reading.kind : typed ? (kinds?.some((k) => k.kind.kind === "employer" && k.rows.length > 0) ? "employer" : null) : (picked?.key ?? null);
  const line = reading?.says ?? (typed ? null : (picked?.where ?? null));

  const recents = useRecentSearches("public");
  const shown = SHOWN[useIsMobile() ? "phone" : "wide"];

  const options = React.useMemo((): SuggestOption[] => {
    if (typed.length < 2) return [];
    const out: SuggestOption[] = [];
    if (record && recordHref) {
      out.push(
        record.kind === "receipt"
          ? { id: "action", group: "", label: `Look up USCIS receipt ${record.caseNumber}`, note: "Its status and its block", href: recordHref, icon: FileTextIcon, action: true }
          : { id: "action", group: "", label: `Check case ${record.caseNumber}`, note: "Live status and estimate", href: recordHref, icon: FileTextIcon, action: true },
      );
    } else if (listed) {
      out.push({ id: "action", group: "", label: `Look up ${listed} case numbers`, note: "As one list you can sort and filter", icon: MagnifyingGlassIcon, action: true });
    } else if (asked && asQuestion) {
      out.push({ id: "action", group: "", label: asked.says?.short ?? asked.question, note: "Answered here", href: asked.page, icon: QuestionIcon, action: true });
    } else if (filedOn) {
      // A day alone is a filing day, and two kinds of request are filed on one: the reader picks which.
      const said = shortDate(filedOn) ?? filedOn;
      out.push({ id: "perm-day", group: "", label: `A PERM case filed ${said}`, note: "That day's cases", href: dayHref!, icon: FileTextIcon });
      if (filedOn >= FILINGS_FROM) {
        out.push({ id: "pwd-day", group: "", label: `A wage request filed ${said}`, note: "That day's requests", href: `${dayHref}?kind=pwd`, icon: FileTextIcon });
      }
    } else if (consulates) {
      const many = consulates.posts.length;
      out.push({ id: "action", group: "", label: consular!.postsLabel(consulates), note: many === 1 ? "Its page" : `All ${many}`, icon: GlobeIcon, action: true });
    } else {
      out.push({ id: "action", group: "", label: `Search for “${typed}”`, icon: MagnifyingGlassIcon, action: true });
    }
    // The same question in a few words ("premium refund"): offered, while Enter still reads any name first.
    if (asked && !asQuestion) out.push({ id: `question ${asked.id}`, group: "Answered here", label: asked.says?.short ?? asked.question, href: asked.page, icon: QuestionIcon });
    // Kept by the site's one plain search (every typed word, any order); the very line typed is the row above.
    const same = normalizeText(typed);
    for (const r of recents.filter((s) => normalizeText(s.label) !== same && hasEveryWord(typed, [s.label])).slice(0, shown.recent)) {
      out.push({ id: `recent ${r.href}`, group: "Recent searches", label: r.label, href: r.href, icon: ClockCounterClockwiseIcon });
    }
    const groups: Record<string, { heading: string; shown: number }> = {
      employer: { heading: "Employers", shown: shown.employer },
      attorney: { heading: "Law firms", shown: shown.attorney },
      occupation: { heading: "Jobs", shown: shown.occupation },
    };
    for (const k of kinds ?? []) {
      const g = groups[k.kind.kind]!;
      for (const r of k.rows.slice(0, g.shown)) {
        out.push({
          id: `${k.kind.kind} ${r.href}`,
          group: g.heading,
          label: r.name,
          note: r.live ? `Not published yet, ${formatInt(r.total)} ${r.total === 1 ? "case" : "cases"}` : filings(r.total),
          href: r.href,
        });
      }
    }
    // Named with "court" or "judge", they come before the employers; else after every other name.
    const courts = asking
      ? courtPagesFor(typed, courtPages, shown).map((p): SuggestOption => ({
          id: `court ${p.href}`,
          group: p.kind === "court" ? "Immigration courts" : "Immigration judges",
          label: p.name,
          note: courtPageNote(p, formatInt),
          href: p.href,
        }))
      : [];
    const firstName = out.findIndex((o) => NAME_GROUPS.has(o.group));
    out.splice(readCourtLine(typed).kind && firstName >= 0 ? firstName : out.length, 0, ...courts);
    for (const s of guess.suggestions.slice(0, shown.guess)) {
      out.push({ id: `guess ${s.href}`, group: "Did you mean", label: s.name, note: `${KIND_NOUN[s.kind]}, ${filings(s.cases)}`, href: s.href });
    }
    return out;
  }, [typed, record, recordHref, listed, asked, asQuestion, recents, kinds, courtPages, asking, guess.suggestions, shown, filedOn, dayHref, consular, consulates]);

  const open = focused && !dismissed && options.length > 0;
  const send = () => {
    const form = formRef.current;
    if (!form) return;
    if (typeof form.requestSubmit === "function") form.requestSubmit();
    else form.submit();
  };

  const [opening, setOpening] = React.useState<string | null>(null);
  const [openingPending, startOpening] = React.useTransition();
  const openingNow = openingPending ? opening : null;

  const pick = (o: SuggestOption, at: number) => {
    if (o.action) {
      send();
      return;
    }
    const href = o.href;
    if (!href) return;
    // A picked name is kept by its name, at its page; a receipt is never kept (recordSearch refuses one).
    recordSearch({ label: o.label, href });
    trackSearchResultClicked("home-box", o.group || "action", at);
    if (asked && o.id === `question ${asked.id}`) trackQuestionOpened(questions!.listedId(asked), source ?? "home-box");
    setDismissed(true);
    // A name's page is a full server render: the box says it heard the pick until the page arrives.
    setOpening(o.label);
    startOpening(() => pushWithProgress(router, href));
  };

  const keys = useSuggestKeys({ options, open, listId, onPick: pick, setDismissed, canReopen: typed.length >= 2 });

  const looking = asking && kinds === null;
  const said = openingNow
    ? `Opening ${openingNow}.`
    : open
      ? `${options.length} ${options.length === 1 ? "suggestion" : "suggestions"}.`
      : "";

  return (
    <form
      data-next-step
      ref={formRef}
      method="get"
      action={FIND_PATH}
      role="search"
      aria-label={FIND_LABEL}
      className={cn("@container", className)}
      onSubmit={(e) => {
        const typedNow = new FormData(e.currentTarget).get("q");
        if (source) trackLookup(source, typeof typedNow === "string" ? typedNow : "");
        // The first row says the question the search will open: sending the box opens it.
        if (asked && asQuestion) trackQuestionOpened(questions!.listedId(asked), source ?? "home-box");
        setDismissed(true);
      }}
    >
      {/* One line over the field: the label, until there's something truer to say about what's typed or picked. */}
      <label htmlFor={inputId} className={line ? "sr-only" : "block text-balance text-sm font-semibold"}>
        {FIND_LABEL}
      </label>{" "}
      {line ? (
        <p id={lineId} className="text-balance text-sm font-semibold">
          {keepWhole(line)}
        </p>
      ) : null}{" "}
      <div className={cn(BOX_ROW, "mt-2")}>
        {/* Empty, the box offers a signed-in person's own case numbers and receipts first, then recent searches. */}
        <RecentSearchesField record="submit" own="all" value={value} className={BOX_FIELD}>
          <input
            ref={inputRef}
            id={inputId}
            name="q"
            type="text"
            {...keys.input}
            aria-describedby={line ? lineId : undefined}
            value={value}
            required
            onInvalid={(e) => {
              e.currentTarget.setCustomValidity(EMPTY_PRESS);
              if (source) trackLookup(source, "");
            }}
            onInput={(e) => e.currentTarget.setCustomValidity("")}
            onChange={(e) => {
              setValue(e.target.value);
              setDismissed(false);
            }}
            onPaste={(e) =>
              onPasteLines(e, (v) => {
                setValue(v);
                setDismissed(false);
              })
            }
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={keys.onKeyDown}
            placeholder={picked ? picked.example : examples?.length ? example : placeholder}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            translate="no"
            maxLength={NUMBERS_TEXT_MAX}
            className={BOX_INPUT}
          />{" "}
          {open ? (
            <SuggestPanel
              listId={listId}
              options={options}
              active={keys.active}
              onHover={keys.setActive}
              onPick={pick}
              foot={looking ? "Looking up names…" : allFailed ? "Names couldn't be looked up just now. Search still reads them." : null}
            />
          ) : null}
        </RecentSearchesField>{" "}
        <button
          type="submit"
          data-ph-capture-attribute-cta="find-box"
          className={cn(BOX_BUTTON, "@max-md:w-14 @max-md:px-0")}
        >
          <MagnifyingGlassIcon aria-hidden="true" weight="bold" className="size-6 @md:hidden" />
          <span className="@max-md:sr-only">Search</span>
        </button>
      </div>{" "}
      <ul aria-label="What you can type" className="mt-3 flex flex-wrap gap-1.5 @md:gap-2">
        {KINDS.map((k) => (
          <React.Fragment key={k.key}>
            <li>
              <button
                type="button"
                aria-pressed={lit === k.key}
                onClick={() => {
                  setPicked(k);
                  inputRef.current?.focus();
                }}
                className={cn(
                  "min-h-11 border-2 px-2 text-sm font-semibold @md:px-3",
                  lit === k.key ? "border-foreground bg-primary text-black" : "border-transparent bg-tint text-foreground hover:border-foreground dark:bg-muted",
                )}
              >
                {k.word}
                {k.rest ? <span className="@max-md:sr-only">{k.rest}</span> : null}
              </button>
            </li>{" "}
          </React.Fragment>
        ))}
      </ul>{" "}
      {openingNow ? (
        <p aria-hidden="true" className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
          <CircleNotchIcon weight="bold" className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />{" "}
          <span className="min-w-0 break-words">Opening {openingNow}…</span>
        </p>
      ) : null}
      <span aria-live="polite" aria-atomic="true" className="sr-only">
        {said}
      </span>
    </form>
  );
}
