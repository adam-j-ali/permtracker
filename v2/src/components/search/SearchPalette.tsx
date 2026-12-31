"use client";

/**
 * The site-wide search palette: pages, tools, articles, and the live
 * employer / law-firm / occupation lookup, in one box.
 *
 * WHY IT EXISTS. The public surface is ~21,000 URLs deep and the tab strip
 * that navigates it is 15 flat chips; three different per-page search
 * patterns existed and nothing searched across them. This is the one box.
 *
 * WHATEVER A PERSON HAS, read by its SHAPE (src/lib/universalQuery.ts), and the
 * first row acts on it: a case number opens the case-status lookup, a receipt
 * the receipt lookup, a month that filing month's page (with the timeline
 * calculator's estimate beside it), a day the cases filed that day, and any
 * words the search of every case. Everything else is matched client-side against the page index,
 * the consulates, the job titles, the cities and the articles, while the
 * entity lookup queries the same `?q=` endpoint the index pages use,
 * debounced, three kinds in parallel.
 *
 * THE ORDER IS WORKED OUT HERE, NOT BY CMDK (D14): `rankGroups`
 * (lib/search/paletteRank.ts) scores every row (an exact name, then the words
 * at a word's start, then inside one, then the keywords, then a near
 * spelling), puts each group where its best row puts it, and cmdk is handed
 * the rows in that order with its own filter off. cmdk 1.1.1 could not move a
 * group whose name has a space, so an exact page name could sit sixth.
 *
 * Mounted lazily by SiteSearch (dynamic import on first open), so the public
 * pages ship none of this until someone asks for it.
 */

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { Command } from "cmdk";
import { CircleNotchIcon, ClockCounterClockwiseIcon, FolderUserIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";

import { staticIndex } from "@/lib/search/siteIndex";
import { useArticles } from "@/lib/search/articleList";
import { useCities } from "@/lib/search/cityList";
import { useConsulates } from "@/lib/search/consulateList";
import { useCourtPages } from "@/lib/search/courtPageList";
import { courtPageNote } from "@/lib/search/courtPages";
import { shapedPage } from "@/lib/search/shapedPage";
import { salaryAsked } from "@/lib/search/salaryAsked";
import { FIND_PATH } from "@/lib/search/paths";
import { rankGroups, type RankGroup, type Rankable } from "@/lib/search/paletteRank";
import { listedId, questionComesFirst, questionFor, TYPED_QUESTIONS, type TypedQuestion } from "@/lib/search/questions";
import { socTitleLabel, useSocTitles } from "@/lib/search/socTitleList";
import { GROUPS } from "@/lib/siteMap";
import { useNameSuggestions } from "@/components/search/DidYouMean";
import { KIND_NOUN } from "@/lib/search/suggestTypes";
// The palette carried a byte-identical copy of this regex pair. One rule,
// one module: `caseNumberShape` is the client-side wide form (G- and A-, and
// by shape the P- and I- numbers that share the current layout).
import { normaliseCaseNumber } from "@/lib/caseNumberShape";
import { looksLikeReceipt, normaliseReceipt, readPartialReceipt } from "@/lib/uscis/receipt";
import { receiptRangeOf } from "@/lib/search/receiptRange";
import { trackPaletteSelected, trackQuestionOpened, trackSearchMiss, trackSearchSent, type SearchKind } from "@/lib/funnelEvents";
import { readQuery } from "@/lib/universalQuery";
import { easternDay } from "@convex/lib/time";
import { longDate, monthYear } from "@convex/lib/months";
import { formatInt } from "@/lib/format";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";
import { caseSearchHref } from "@/lib/caseSearchPlan";
import { postHref, postsNamed } from "@/lib/consular/postNamed";
import { postNameFromSlug } from "@/lib/consular/postName";
import { recordSearch } from "@/lib/search/recentSearches";
import {
  ClearRecentButton,
  RECENT_CLEARED,
  RECENT_HEADING,
  listedWords,
  ownNumberHref,
  recentSearchCount,
  useRecentSearches,
  withoutOwn,
} from "@/components/search/RecentSearches";
import { cn } from "@/lib/utils";
import { OWN_CASES_HEADING, OWN_CLICK_UNREAD, ownNumbersOfKind, useOwnNumbers } from "@/components/search/useOwnNumbers";
import { keepWhole } from "@/components/ui/keep-whole";
import { lookupNames } from "@/lib/search/nameLookup";
import { useClearanceFor } from "@/hooks/useClearanceFor";
import { pushWithProgress } from "@/lib/navigationProgress";
import { NUMBERS_TEXT_MAX } from "@/lib/search/numbers";

export interface SearchArticle {
  title: string;
  href: string;
  kind: string;
}

interface EntityHit {
  name: string;
  href: string;
  total: number;
  kindLabel: string;
  /** "See every match" row: the kind's index page, filtered by the query. */
  more?: boolean;
}

/** The filing months the timeline calculator takes, as the palette offered them before (2020 to 2035). */
function estimableMonth(month: string): boolean {
  const year = Number(month.slice(0, 4));
  return year >= 2020 && year <= 2035;
}

/** One row of the palette's matched groups, ranked by `rankGroups`. */
interface PaletteRow extends Rankable {
  /** cmdk's value for the row: one per row, so the row the keys are on is never two. */
  id: string;
  href: string;
  /** What the row says. */
  label: string;
  /** A short note at the row's end: an article's kind, a name's kind and cases. */
  note?: string;
  /** Typed text a program name runs through (keepWhole); a name DOL prints is shown as printed. */
  whole?: boolean;
  /** Picking it keeps what was typed among recent searches, not the row's label ("Every employer matching ..."). */
  keepsQuery?: boolean;
  /** What a search that ends on this row was: a name in DOL's data, or words that found a page. */
  kind: SearchKind;
  /** The listed question this row answers, by its id. */
  question?: string;
}

/**
 * Between two groups whose best rows match alike: the site's own pages and consulates first, then the names in
 * DOL's data, then the job titles and cities, then the articles, then the guesses at a name.
 */
const PRIORITY = { pages: 4, data: 3, lists: 2, articles: 1, guesses: 0 } as const;
/** Rows a long list (the job titles, the cities) shows at most, as the name lookup shows five of each kind. */
const LIST_ROWS = 5;

/** One look for the palette's rows: a quiet grey for the row the keys are on. */
const ROW = "flex cursor-pointer items-baseline justify-between gap-3 px-3 py-2.5 text-base data-[selected=true]:bg-accent";
/** A row that acts on what was typed (a case number, a month, every filing). */
const ACTION_ROW = "cursor-pointer border-l-2 border-primary-text bg-tint px-3 py-3 text-base font-semibold data-[selected=true]:bg-accent";
const GROUP_HEADING = "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-sm [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground";
/** The recent searches' heading: a full 44px row, so Clear sits beside it at its own height. */
const RECENT_GROUP =
  "[&_[cmdk-group-heading]]:flex [&_[cmdk-group-heading]]:min-h-11 [&_[cmdk-group-heading]]:items-center [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:text-sm [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground";
/** The page groups, in the order the Data menu has them. */
const PAGE_GROUPS = ["Go to", ...GROUPS, "Learn"] as const;

/**
 * Every group the index files a page under, in the menu's order, the index's own groups (USCIS offices, form pages,
 * review stages) before Learn. Until Nov 25 2026 only PAGE_GROUPS rendered, so those pages were in the index and never
 * shown: "hartford field office" found no office.
 */
function groupsOf(pages: readonly { group: string }[]): string[] {
  const used = [...new Set(pages.map((p) => p.group))];
  const known = new Set<string>(PAGE_GROUPS);
  const head = PAGE_GROUPS.filter((g) => g !== "Learn" && used.includes(g));
  const extra = used.filter((g) => !known.has(g));
  return [...head, ...extra, ...(used.includes("Learn") ? ["Learn"] : [])];
}

const questionRow = (q: TypedQuestion): PaletteRow => ({
  kind: "words",
  id: `question ${q.id}`,
  href: q.page,
  label: q.says?.short ?? q.question,
  name: q.question,
  whole: true,
  question: listedId(q),
});

/** The questions people ask, each row opening the place that answers it. */
const QUESTION_ROWS: readonly PaletteRow[] = TYPED_QUESTIONS.map(questionRow);

/** Rows per kind in the palette. The route says whether more match. */
const PALETTE_PER_KIND = 5;

export function SearchPalette({
  open,
  onOpenChange,
  onReady,
  initialQuery = "",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Fired once this module has mounted, so the trigger can stop spinning. */
  onReady?: () => void;
  /** What was already typed in the header's box when the palette opened. */
  initialQuery?: string;
}) {
  const router = useRouter();
  // Fetched the first time the palette opens and kept for the visit; the page
  // itself no longer carries the list (src/app/articles.json).
  const { articles, failed: articlesFailed, ready: articlesReady } = useArticles(true);
  // Every consulate with a page (/consulates.json, Batch 5): listed once something is typed, matched like the pages.
  const { list: consulates, failed: consulatesFailed, ready: consulatesReady } = useConsulates(open);
  // The name rows ask the employer and attorney searches, which sit behind Cloudflare's browser check: an open
  // palette gets Turnstile's clearance while the reader types.
  useClearanceFor(open ? "/api/perm-entities/employer" : null);
  // Every job title page (/soc-titles.json) and every city page (/cities.json), the same way.
  const { list: socTitles, failed: titlesFailed, ready: titlesReady } = useSocTitles(open);
  const { list: cities, failed: citiesFailed, ready: citiesReady } = useCities(open);
  // Every immigration court and judge with a page (/court-names.json), the same way.
  const { list: courtPages, failed: courtsFailed, ready: courtsReady } = useCourtPages(open);
  const pathname = usePathname();
  const [query, setQuery] = React.useState(initialQuery);
  // Each opening starts from what the box held at that moment.
  const [openedWith, setOpenedWith] = React.useState<string | null>(null);
  if (open && openedWith !== initialQuery) {
    setOpenedWith(initialQuery);
    setQuery(initialQuery);
  }
  if (!open && openedWith !== null) setOpenedWith(null);
  const [entityHits, setEntityHits] = React.useState<EntityHit[]>([]);
  const [searchingEntities, setSearchingEntities] = React.useState(false);
  // A FAILED LOOKUP IS NOT AN EMPTY ONE. Each kind used to `catch { return [] }`
  // on its own, so a dead network, a 500 and "no such employer" all rendered as
  // "Nothing matches" - the interface confidently reporting an answer it never
  // got. The count of kinds that threw is kept so the box can say which it is.
  const [entityError, setEntityError] = React.useState(false);
  // The query the name lookup last answered for, so an answer is never read as the answer to what's typed now.
  const [entityFor, setEntityFor] = React.useState<string | null>(null);

  // This module is loaded on the first open, so the trigger has been showing a
  // spinner since the click. Mounting is the moment that ends.
  React.useEffect(() => {
    onReady?.();
  }, [onReady]);

  // Inline arrow, not a bare `staticIndex` reference: `react-hooks/use-memo`
  // requires the first argument to be an inline function expression so the
  // compiler can see the computation it is memoizing. Behaviour is identical,
  // staticIndex takes no arguments.
  const pages = React.useMemo(() => staticIndex(), []);
  const pageGroups = React.useMemo(() => groupsOf(pages), [pages]);
  const caseNumber = normaliseCaseNumber(query);
  // A USCIS receipt typed here goes to its own page, which reads it and saves it in this browser (Nov 25 2026).
  const receipt = caseNumber ? null : normaliseReceipt(query);
  // A receipt cut to 7 to 12 characters, or with a masked ending: its range of receipts, the page the search box
  // opens for it too (src/lib/search/find.ts).
  const range = caseNumber || receipt ? null : receiptRangeOf(query);
  // A receipt with one usual slip (a zero for the letter O, an I for a one): the number it most likely is.
  const meant = caseNumber || receipt || range ? null : readPartialReceipt(query).suggestion;
  // A receipt half typed is still nobody's name: never sent to the name search.
  const receiptish = !caseNumber && (looksLikeReceipt(query) || range !== null || meant !== null);
  // A month or a day, however it's written: its filings' page, and for a month the estimate too.
  const read = readQuery(query, easternDay());
  const month = read.kind === "month" ? read.value : null;
  const day = read.kind === "date" ? read.value : null;
  const monthPage = month ? read.href : null;
  const dayPage = day ? read.href : null;
  const estimate = month && estimableMonth(month) ? month : null;
  // A month or a day the site shows: never a name, so never sent to the name search.
  const dated = Boolean(monthPage || dayPage || estimate);
  // The closest employer, firm and occupation names, asked for only once the
  // exact lookup has come back with none.
  const { suggestions, loading: suggesting, settled: suggestionsSettled } = useNameSuggestions(
    "all",
    query,
    !caseNumber && !receiptish && !dated && !searchingEntities && !entityError && entityHits.length === 0 && query.trim().length >= 3,
  );

  /**
   * Going somewhere, with the palette staying up until it arrives.
   *
   * IT USED TO CLOSE FIRST AND PUSH SECOND. Every destination here is a real
   * navigation and several are slow (`/perm-case-status` asks DOL live and has
   * been measured at ~3.5s; an employer page is a cold server render), so the
   * reader pressed Enter, the palette vanished, and the page they were already
   * on sat there unchanged for seconds with nothing to say it had heard them.
   * That is the reported bug in its purest form: a click, then nothing.
   *
   * `startTransition` gives the pending flag React already has for this, and
   * the palette closes itself when the transition settles - whether that ends
   * on a new route or not, so a push that goes nowhere cannot strand it open.
   */
  const [navPending, startNav] = React.useTransition();
  const [navTarget, setNavTarget] = React.useState<string | null>(null);

  // What this visitor searched for lately, offered while nothing is typed. A pick from the list made with nothing
  // typed is a move, not a search, so `go` keeps a search only when it's handed one.
  const searched = useRecentSearches("public");
  // Signed in, the person's own numbers come first; asked for when the palette opens, never signed out.
  const ownNumbers = useOwnNumbers(open);
  const mine = React.useMemo(() => ownNumbersOfKind(ownNumbers, "all"), [ownNumbers]);
  const recents = React.useMemo(() => withoutOwn(searched, mine), [searched, mine]);
  const showOwn = query.trim() === "" && mine.length > 0;
  const showRecents = query.trim() === "" && recents.length > 0;
  const [recentsCleared, setRecentsCleared] = React.useState(false);
  React.useEffect(() => {
    if (!open) setRecentsCleared(false);
  }, [open]);
  const inputRef = React.useRef<HTMLInputElement>(null);

  /**
   * `kind` says what the person typed, for the search's own event (site_search_submitted): never the typed text, only
   * what kind of thing it was and the kind of page it opened. A pick made with nothing typed is a move, not a search.
   */
  const go = React.useCallback(
    (href: string, label: string, search?: string | null, kind?: SearchKind) => {
      if (search) recordSearch({ label: search, href });
      if (kind) trackSearchSent(kind, href);
      trackPaletteSelected(href);
      setNavTarget(label);
      startNav(() => {
        pushWithProgress(router, href);
      });
    },
    [router],
  );

  React.useEffect(() => {
    if (navTarget === null || navPending) return;
    setNavTarget(null);
    setQuery("");
    onOpenChange(false);
  }, [navTarget, navPending, onOpenChange, pathname]);

  // Entity lookup, debounced. Three kinds in parallel against the same
  // cached `?q=` route the index pages use.
  React.useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < 2 || caseNumber || receiptish || dated) {
      setEntityHits([]);
      // `setSearchingEntities(false)` HAS TO BE ON THIS PATH TOO. It was not,
      // and the flag is only ever set true by the branch below - so typing
      // "abc" and then deleting a character took the early return with the
      // flag still true, and the box said "Searching the corpus..." for the
      // rest of the session with nothing in flight. A stuck spinner is worse
      // than no spinner: it is a claim that never becomes false.
      setSearchingEntities(false);
      setEntityError(false);
      setEntityFor(null);
      return;
    }
    let cancelled = false;
    setSearchingEntities(true);
    const t = setTimeout(async () => {
      const needle = q.slice(0, SEARCH_TEXT_MAX);
      const results = (await lookupNames(needle, PALETTE_PER_KIND)).map(({ kind: { base, label, plural }, rows, more, failed }) => {
        const hits: EntityHit[] = rows.map((r) => ({
          name: r.name,
          href: r.href,
          total: r.total,
          kindLabel: r.live ? "Employer, not published yet" : label,
        }));
        if (more) {
          hits.push({
            name: `Every ${plural.replace(/s$/, "")} matching \u201c${needle}\u201d`,
            href: `${base}?q=${encodeURIComponent(needle)}`,
            total: 0,
            kindLabel: label,
            more: true,
          });
        }
        return { rows: hits, failed };
      });
      if (!cancelled) {
        const rows = results.flatMap((r) => r.rows);
        setEntityHits(rows);
        // Only when EVERY kind failed. One kind erroring while the others
        // answer is a partial result, not an outage, and saying "the search
        // did not load" over a list of hits would be its own lie.
        setEntityError(rows.length === 0 && results.every((r) => r.failed));
        setSearchingEntities(false);
        setEntityFor(q);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, open, caseNumber, receiptish, dated]);

  // Escape closes, Tab stays inside, and focus goes back where it came from.
  //
  // THE COMMENT THIS REPLACES SAID THE DIALOG ELEMENT HANDLED CONTAINMENT.
  // There is no dialog element: this is a plain `<div>` over the page, so Tab
  // walked straight out of the palette into the header and the article behind
  // it while the overlay stayed up - every one of those stops invisible under
  // the scrim. Keyboard operability is a floor here, not a nicety.
  const panelRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const returnTo = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onOpenChange(false);
        return;
      }
      if (e.key !== "Tab") return;
      const root = panelRef.current;
      if (!root) return;
      const focusable = root.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      // cmdk keeps selection on the input and moves it with the arrow keys, so
      // in practice there are one or two stops; the wrap still has to exist or
      // the second Tab leaves.
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      } else if (!root.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      returnTo?.focus?.();
    };
  }, [open, onOpenChange]);

  // Every row the matched groups can hold, built once per list, so the ranking's normalised names are kept between keys.
  const pageGroupRows = React.useMemo(
    () =>
      pageGroups.map((group) => ({
        group,
        rows: pages
          .filter((p) => p.group === group)
          .map((p): PaletteRow & { main?: boolean } => ({
            kind: "words",
            id: `page ${p.href}`,
            href: p.href,
            label: p.label,
            name: p.label,
            keywords: p.keywords,
            whole: true,
            ...(p.aliases ? { aliases: p.aliases } : {}),
            ...(p.main ? { main: true } : {}),
          })),
      })),
    [pages, pageGroups],
  );
  const consulateRows = React.useMemo(
    () => consulates.map((c): PaletteRow => ({ kind: "words", id: `consulate ${c.href}`, href: c.href, label: c.label, name: c.label, keywords: c.keywords, whole: true })),
    [consulates],
  );
  const titleRows = React.useMemo(
    () =>
      socTitles.map((t): PaletteRow => ({ kind: "words", id: `title ${t.href}`, href: t.href, label: socTitleLabel(t), name: t.title, keywords: t.code ?? "", whole: true })),
    [socTitles],
  );
  const cityRows = React.useMemo(
    () => cities.map((c): PaletteRow => ({ kind: "words", id: `city ${c.href}`, href: c.href, label: c.label, name: c.label, keywords: c.keywords })),
    [cities],
  );
  const courtRows = React.useMemo(() => {
    const row = (p: (typeof courtPages)[number]): PaletteRow => ({
      kind: "words",
      id: `court ${p.href}`,
      href: p.href,
      label: p.name,
      name: p.name,
      keywords: p.kind === "court" ? "immigration court eoir" : "immigration judge ij",
      note: courtPageNote(p, formatInt),
    });
    return { court: courtPages.filter((p) => p.kind === "court").map(row), judge: courtPages.filter((p) => p.kind === "judge").map(row) };
  }, [courtPages]);
  const articleRows = React.useMemo(
    () =>
      articles.map((a): PaletteRow => ({ kind: "words", id: `article ${a.href}`, href: a.href, label: a.title, name: a.title, keywords: a.kind, note: a.kind, whole: true })),
    [articles],
  );
  const entityRows = React.useMemo(
    () =>
      entityHits.map(
        (h): PaletteRow => ({
          kind: "name",
          id: `data ${h.href}`,
          href: h.href,
          label: h.name,
          name: h.name,
          note: h.more ? "More than fit here" : `${h.kindLabel}, ${h.total.toLocaleString("en-US")} ${h.total === 1 ? "case" : "cases"}`,
          // "Every employer matching ..." says the query back: shown, never what places the group.
          ...(h.more ? { unranked: true, keepsQuery: true } : {}),
        }),
      ),
    [entityHits],
  );
  const suggestionRows = React.useMemo(
    () =>
      suggestions.map(
        (h): PaletteRow => ({
          kind: "name",
          id: `suggest ${h.href}`,
          href: h.href,
          label: h.name,
          name: h.name,
          note: `${KIND_NOUN[h.kind]}, ${h.cases.toLocaleString("en-US")} ${h.cases === 1 ? "case" : "cases"}`,
        }),
      ),
    [suggestions],
  );

  const typed = query.trim();
  // Ranking about 7,700 rows takes 3 to 20 ms a key on a fast laptop and several times that on a phone, so it
  // follows the box at React's low priority: the letters show the moment they're typed, the list a beat later.
  const ranked = React.useDeferredValue(typed);
  // Before anything is typed: the main jobs in the menu's groups, then the articles, in their own order.
  // Once something is: every group ranked, the best group first.
  const shown = React.useMemo((): { heading: string; rows: PaletteRow[] }[] => {
    if (ranked === "") {
      return [
        ...pageGroupRows.map(({ group, rows }) => ({ heading: group, rows: rows.filter((r) => r.main) })),
        { heading: "Articles", rows: articleRows },
      ].filter((g) => g.rows.length > 0);
    }
    // The question the line asks, however it's worded: first when the line reads as one or fits one closely, else last.
    const asked = questionFor(ranked);
    // Its row is the answer's own: a question about one office, or one filing month, carries that page and that name,
    // and the month's is in no list.
    const answered = asked ? questionRow(asked) : undefined;
    const question = answered ? [answered] : [];
    // A line that names a page by its shape (a month's bulletin, one category's cutoff) opens with that page, and one
    // that names a consulate, or a country, with every consulate there (a question about it before them).
    const shaped = shapedPage(ranked, new Date(), cityRows, socTitles);
    const named = shaped ? null : postsNamed(ranked);
    const namedRows = (named?.posts ?? []).map((post): PaletteRow => {
      const id = `consulate ${postHref(post)}`;
      const label = `${postNameFromSlug(post)} consulate`;
      return consulateRows.find((r) => r.id === id) ?? { kind: "words", id, href: postHref(post), label, name: label };
    });
    const groups: RankGroup<PaletteRow>[] = [
      // Kept on the list whatever the ranking says: the closest names to a search that matched none exactly.
      { heading: "Did you mean", rows: suggestionRows, priority: PRIORITY.guesses, given: true },
      // The lookup's answer to what's typed, in its own order. While the next answer is on its way, the last one's
      // names stay only where they still match.
      { heading: "In the data", rows: entityRows, priority: PRIORITY.data, given: entityFor === ranked },
      ...pageGroupRows.map(({ group, rows }) => ({ heading: group, rows, priority: PRIORITY.pages })),
      // A line that names its consulates needs few others: "India consulate" matches every one by the second word.
      { heading: "Consulates", rows: consulateRows.filter((c) => !namedRows.includes(c)), priority: PRIORITY.pages, limit: namedRows.length > 0 ? LIST_ROWS : undefined },
      { heading: "Questions", rows: QUESTION_ROWS.filter((q) => q.id !== answered?.id), priority: PRIORITY.articles, limit: LIST_ROWS },
      { heading: "Job titles", rows: titleRows, priority: PRIORITY.lists, limit: LIST_ROWS, longList: true },
      { heading: "Cities", rows: cityRows, priority: PRIORITY.lists, limit: LIST_ROWS, longList: true },
      { heading: "Immigration courts", rows: courtRows.court, priority: PRIORITY.lists, limit: LIST_ROWS },
      { heading: "Immigration judges", rows: courtRows.judge, priority: PRIORITY.lists, limit: LIST_ROWS, longList: true },
      { heading: "Articles", rows: articleRows, priority: PRIORITY.articles },
    ];
    const matched = rankGroups(ranked, groups);
    const here = (rows: PaletteRow[]) => (rows.length > 0 ? [{ heading: "Answered here", rows }] : []);
    if (shaped) {
      // The page itself is the answer, so its own row isn't listed a second time below.
      const others = matched
        .map((g) => ({ ...g, rows: g.rows.filter((r) => r.href !== shaped.href) }))
        .filter((g) => g.rows.length > 0);
      return [...here([{ kind: "words", id: `shaped ${shaped.href}`, href: shaped.href, label: shaped.label, name: shaped.label }]), ...others];
    }
    // A line asking what an employer or a job pays on an H-1B opens its answer, which the search's route works out.
    if (salaryAsked(ranked)?.splits.length) {
      const href = `${FIND_PATH}?${new URLSearchParams({ q: ranked })}`;
      return [...here([{ kind: "words", id: "salary", href, label: `H-1B salary answer for "${ranked}"`, name: ranked }]), ...matched];
    }
    if (questionComesFirst(ranked)) return [...here([...question, ...namedRows]), ...matched];
    return namedRows.length > 0 ? [...here([...namedRows, ...question]), ...matched] : [...matched, ...here(question)];
  }, [ranked, pageGroupRows, articleRows, suggestionRows, entityRows, entityFor, consulateRows, titleRows, socTitles, cityRows, courtRows]);

  // The row the keys are on follows the best match: when an answer arriving later (the name lookup, a list) puts a
  // new row first, Enter opens that one, not whatever was first a moment before.
  const actionId = caseNumber
    ? `case ${caseNumber}`
    : receipt
      ? `receipt ${receipt}`
      : monthPage
        ? `month ${month}`
        : dayPage
          ? `day ${day}`
          : estimate
            ? `estimate ${estimate}`
            : null;
  const allResultsId = !caseNumber && !dated && typed.length >= 2 ? `all programs ${typed}` : null;
  const emptyTop = showOwn ? `own ${mine[0]!.number}` : showRecents ? `recent ${recents[0]!.href}` : null;
  const topId = actionId ?? emptyTop ?? shown[0]?.rows[0]?.id ?? allResultsId;
  const [selected, setSelected] = React.useState("");
  React.useEffect(() => {
    if (topId !== null) setSelected(topId);
  }, [topId]);
  // New words, or a new best match, start the list at its top: while the rows change, the command list scrolls to where
  // the old pick now sits, which left the best match out of sight above.
  const listRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (listRef.current) listRef.current.scrollTop = 0;
    });
    return () => cancelAnimationFrame(frame);
  }, [topId, ranked]);

  // A search of three letters or more that found nothing anywhere, once every lookup has answered, is recorded
  // (its words only; trackSearchMiss says which words): what people look for and don't find is what search learns next.
  const missed = React.useRef(new Set<string>());
  React.useEffect(() => {
    if (!open) missed.current.clear();
  }, [open]);
  const listsIn = articlesReady && consulatesReady && titlesReady && citiesReady && courtsReady;
  const listFailed = articlesFailed || consulatesFailed || titlesFailed || citiesFailed || courtsFailed;
  const nothingFound =
    open &&
    typed.length >= 3 &&
    !caseNumber &&
    !receipt &&
    !receiptish &&
    !dated &&
    entityFor === typed &&
    !entityError &&
    entityHits.length === 0 &&
    suggestionsSettled &&
    suggestions.length === 0 &&
    listsIn &&
    !listFailed &&
    ranked === typed &&
    shown.length === 0;
  React.useEffect(() => {
    if (!nothingFound || missed.current.has(typed)) return;
    missed.current.add(typed);
    trackSearchMiss(typed);
  }, [nothingFound, typed]);

  if (!open) return null;

  // The bridge to the cross-program search, under the best group. The name rows answer "who is this employer"; this
  // one answers "what have they filed", across PERM, wage requests and LCAs at once, which no other row covers.
  const allResults =
    allResultsId !== null ? (
      <Command.Item
        value={allResultsId}
        onSelect={() => go(caseSearchHref({ q: query }), `every case matching "${typed}"`, query, "words")}
        className={ACTION_ROW}
      >
        All results for &ldquo;{typed}&rdquo;
      </Command.Item>
    ) : null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-black/60 px-4 pt-[12vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onOpenChange(false);
      }}
      role="presentation"
    >
      <Command
        ref={panelRef}
        label="Search PERM Tracker"
        shouldFilter={false}
        value={selected}
        onValueChange={setSelected}
        role="dialog"
        aria-modal="true"
        aria-label="Search PERM Tracker"
        className="w-full max-w-xl border-border bg-background text-foreground border"
      >
        <div className="flex items-center gap-2 border-b-2 border-border px-4">
          {navPending ? (
            <CircleNotchIcon
              aria-hidden="true"
              className="h-4 w-4 shrink-0 animate-spin text-foreground motion-reduce:animate-none"
              weight="bold"
            />
          ) : (
            <MagnifyingGlassIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          <Command.Input
            maxLength={NUMBERS_TEXT_MAX}
            ref={inputRef}
            autoFocus
            value={query}
            onValueChange={(v) => {
              setQuery(v);
              setRecentsCleared(false);
            }}
            /* MEASURED, NOT ESTIMATED. The old string was 60 characters and
               487.8px of real Inter at 16px; this input's box is 226px wide on
               a 320px phone and 266px on a 360px one, so two thirds of it was
               simply not on screen and the field stopped saying what it takes.
               This one is 214.5px, under the 220px floor `scripts/audit_
               placeholders.py` derives, so it fits every width. The full list
               is in the hint line below, which is where a list belongs. */
            placeholder="Case number, name or date"
            className="min-h-[52px] w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
        </div>
        {/* The persistent hint. It does not truncate, it does not disappear
            the moment you type, and it is the only place that can hold the
            whole list of what this box accepts. */}
        <p className="border-b-2 border-border px-4 py-2 text-sm leading-snug text-muted-foreground">
          A DOL case number or a USCIS receipt goes straight to its record, and a month or a day to the cases filed then.
          Employers, law firms, jobs, cities, consulates, immigration courts and judges, pages and articles show as you type.
        </p>
        {navTarget !== null ? (
          <p
            role="status"
            className="flex items-center gap-2 border-b-2 border-border bg-tint px-4 py-2 text-sm font-bold"
          >
            <CircleNotchIcon
              aria-hidden="true"
              className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
              weight="bold"
            />{" "}
            <span>Opening {navTarget}…</span>
          </p>
        ) : null}
        <p aria-live="polite" aria-atomic="true" className="sr-only">
          {showOwn
            ? listedWords(mine.length, showRecents ? recents.length : 0)
            : showRecents
              ? `${recentSearchCount(recents.length)}.`
              : recentsCleared
                ? RECENT_CLEARED
                : ""}
        </p>
        <Command.List ref={listRef} className="max-h-[55vh] overflow-y-auto p-2">
          {showOwn ? (
            <Command.Group heading={OWN_CASES_HEADING} className={GROUP_HEADING}>
              {mine.map((n) => (
                <Command.Item
                  key={n.number}
                  value={`own ${n.number}`}
                  // A pick is a move, not a search: nothing is kept, and the event names only the kind of page.
                  onSelect={() => go(ownNumberHref(n.number), "your saved number")}
                  className={cn(ROW, OWN_CLICK_UNREAD)}
                >
                  <span className="flex min-w-0 items-center gap-2" data-private>
                    <FolderUserIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />{" "}
                    <span className="shrink-0 font-mono" translate="no">
                      {n.number}
                    </span>{" "}
                    {n.label ? <span className="min-w-0 truncate text-sm text-muted-foreground">{keepWhole(n.label)}</span> : null}
                  </span>
                </Command.Item>
              ))}
            </Command.Group>
          ) : null}
          {showRecents ? (
            /* Before anything is typed: what this visitor searched for lately, first, with Clear beside the
               heading. The button sits outside the group, whose heading cmdk hides from screen readers. */
            <div className="relative">
              <Command.Group heading={RECENT_HEADING} className={RECENT_GROUP}>
                {recents.map((r) => (
                  <Command.Item
                    key={r.href}
                    value={`recent ${r.href}`}
                    onSelect={() => go(r.href, r.label, r.label)}
                    className={cn(ROW, OWN_CLICK_UNREAD)}
                  >
                    <span className="flex min-w-0 items-center gap-2" data-private>
                      <ClockCounterClockwiseIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />{" "}
                      <span className="min-w-0 truncate" translate="no">
                        {r.label}
                      </span>
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>{" "}
              <ClearRecentButton
                className="absolute right-0 top-0"
                onCleared={() => {
                  setRecentsCleared(true);
                  inputRef.current?.focus();
                }}
              />
            </div>
          ) : null}
          {/* WHY THIS IS NOT INSIDE `Command.Empty`. It was, and `Command.Empty`
              renders only when NOTHING matches - but the static index almost
              always matches something, so the corpus lookup ran with no signal
              at all on exactly the queries it exists for. Typing an employer
              name showed a page list and no indication anything was still
              being fetched. */}
          {searchingEntities ? (
            <p
              role="status"
              className="flex items-center gap-2 px-3 py-2.5 text-sm text-muted-foreground"
            >
              <CircleNotchIcon
                aria-hidden="true"
                className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none"
                weight="bold"
              />{" "}
              <span>Searching employers, law firms and jobs…</span>
            </p>
          ) : null}
          {entityError ? (
            <p role="status" className="px-3 py-2.5 text-sm text-soft">
              The name lookup didn&apos;t load, so employers, law firms and jobs are missing from this list. The pages
              below still work.
            </p>
          ) : null}
          {/* The rows that act on exactly what was typed come first, whatever else matches: a number typed without
              its dashes once scored too low against its own row to show its lookup. */}
          {caseNumber ? (
            <Command.Item
              forceMount
              value={`case ${caseNumber}`}
              onSelect={() => go(`/perm-case-status?case=${encodeURIComponent(caseNumber)}`, `case ${caseNumber}`, caseNumber, "case")}
              className={ACTION_ROW}
            >
              Check case {caseNumber}: live status and estimate
            </Command.Item>
          ) : null}
          {receipt ? (
            <Command.Item
              forceMount
              value={`receipt ${receipt}`}
              onSelect={() => go(`/uscis-case-status?receipt=${encodeURIComponent(receipt)}`, `receipt ${receipt}`, receipt, "receipt")}
              className={ACTION_ROW}
            >
              Look up USCIS receipt {receipt}: what it says
            </Command.Item>
          ) : null}
          {meant ? (
            <Command.Item
              forceMount
              value={`receipt ${meant}`}
              onSelect={() => go(`/uscis-case-status?receipt=${encodeURIComponent(meant)}`, `receipt ${meant}`, meant, "receipt")}
              className={ACTION_ROW}
            >
              Did you mean receipt {meant}? Look it up
            </Command.Item>
          ) : null}
          {range ? (
            <Command.Item
              forceMount
              value={`range ${range}`}
              onSelect={() => go(`/uscis-receipt-blocks/${range}`, `receipts starting ${range}`, range, "receipt")}
              className={ACTION_ROW}
            >
              Receipts starting {range}: what the sample checked
            </Command.Item>
          ) : null}
          {monthPage && month ? (
            <Command.Item
              forceMount
              value={`month ${month}`}
              onSelect={() => go(monthPage, `cases filed in ${monthYear(month)}`, query, "month")}
              className={ACTION_ROW}
            >
              Cases filed in {monthYear(month)}: where they stand
            </Command.Item>
          ) : null}
          {dayPage && day ? (
            <Command.Item
              forceMount
              value={`day ${day}`}
              onSelect={() => go(dayPage, `cases filed on ${longDate(day)}`, query, "date")}
              className={ACTION_ROW}
            >
              Cases filed on {longDate(day)}
            </Command.Item>
          ) : null}
          {estimate ? (
            <Command.Item
              forceMount
              value={`estimate ${estimate}`}
              onSelect={() =>
                go(
                  `/tools/perm-timeline-calculator?month=${encodeURIComponent(estimate)}`,
                  `an estimate for ${monthYear(estimate)}`,
                  query,
                  "month",
                )
              }
              className={monthPage ? ROW : ACTION_ROW}
            >
              Estimate for cases filed in {monthYear(estimate)}
            </Command.Item>
          ) : null}

          {/* A number, a receipt, a month or a day has its own row above: "Nothing matches" would contradict it. */}
          {actionId === null ? (
            <Command.Empty className="px-3 py-6 text-sm text-muted-foreground">
              {/* The searching and failure cases are stated above, once, for the
                  whole list. Repeating "searching" here made an empty result and
                  an in-flight one look the same. */}
              {searchingEntities
                ? null
                : suggesting
                  ? `Nothing matches “${query.trim()}” exactly. Looking for close names…`
                  : `Nothing matches “${query.trim()}”. Try an employer, a law firm, a page name, or a case number.`}
            </Command.Empty>
          ) : null}

          {shown.map((g, i) => (
            <React.Fragment key={g.heading}>
              <Command.Group heading={g.heading} className={GROUP_HEADING}>
                {g.rows.map((row) => (
                  <Command.Item
                    key={row.id}
                    value={row.id}
                    onSelect={() => {
                      trackQuestionOpened(row.question, "header");
                      go(row.href, row.label, typed === "" ? null : row.keepsQuery ? query : row.label, typed === "" ? undefined : row.kind);
                    }}
                    className={ROW}
                  >
                    {row.note === undefined ? (
                      row.whole ? keepWhole(row.label) : row.label
                    ) : (
                      <>
                        <span className="min-w-0 truncate">{row.whole ? keepWhole(row.label) : row.label}</span>{" "}
                        <span className="shrink-0 text-sm text-muted-foreground">{row.note}</span>
                      </>
                    )}
                  </Command.Item>
                ))}
              </Command.Group>
              {i === 0 ? allResults : null}
            </React.Fragment>
          ))}
          {shown.length === 0 ? allResults : null}

          {typed !== "" && consulatesFailed && consulates.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">
              Consulates couldn&apos;t load this time. Close search and open it again to retry.
            </p>
          ) : null}
          {typed !== "" && titlesFailed && socTitles.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">
              Job titles couldn&apos;t load this time. Close search and open it again to retry.
            </p>
          ) : null}
          {typed !== "" && citiesFailed && cities.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">
              Cities couldn&apos;t load this time. Close search and open it again to retry.
            </p>
          ) : null}
          {typed !== "" && courtsFailed && courtPages.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">
              Immigration courts and judges couldn&apos;t load this time. Close search and open it again to retry.
            </p>
          ) : null}
          {articlesFailed && articles.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">
              Articles couldn&apos;t load this time. Close search and open it again to retry.
            </p>
          ) : null}
        </Command.List>
        <div className="border-t-2 border-border px-4 py-2 text-sm text-muted-foreground">
          Esc closes. Enter opens. A case number goes straight to the lookup.
        </div>
      </Command>
    </div>
  );
}

export default SearchPalette;
