/**
 * The site's one fuzzy matcher: what every search falls back on when an exact
 * match finds nothing, and what the 404 page uses to say "did you mean".
 *
 * Names here arrive as DOL prints them (capitals, punctuation, form words,
 * "Wal-Mart" beside "Walmart"), page titles as the menus name them, and paths
 * as someone typed them. So a score is the best of two readings:
 *
 * - WORD BY WORD: each word of the query against its closest word in the
 *   candidate (exact, a prefix, or within a few edits for a long enough
 *   word), weighted by the word's length;
 * - LETTERS ONLY: the query and the candidate with their spaces taken out,
 *   so "walmart" finds "Wal-Mart" and "j p morgan" finds "JPMorgan".
 *
 * A query contained at the start of a word scores above either, and one that
 * ends on a word boundary above that, so "intel" ranks Intel Corporation
 * ahead of Intellectt. Plain arithmetic, no dependencies, so the same code
 * runs in the browser and on the server.
 */

/** Lowercase, accents and punctuation gone, "&" read as "and", one space between words. */
export function normalizeText(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** editDistance's three rows, kept between calls: a search compares thousands of names. */
let distanceRows = [new Uint16Array(64), new Uint16Array(64), new Uint16Array(64)];

/**
 * Optimal string alignment distance (Damerau-Levenshtein with adjacent swaps),
 * stopping early: anything over `max` comes back as `max + 1`. Only cells within
 * `max` of the diagonal are worked out, since any other already costs more.
 */
export function editDistance(a: string, b: string, max: number): number {
  const over = max + 1;
  if (Math.abs(a.length - b.length) > max) return over;
  if (a === b) return 0;
  const n = b.length;
  if (distanceRows[0]!.length <= n) distanceRows = distanceRows.map(() => new Uint16Array(2 * n));
  let [prev2, prev, cur] = distanceRows as [Uint16Array, Uint16Array, Uint16Array];
  for (let j = 0; j <= n; j++) prev[j] = Math.min(j, over);
  for (let i = 1; i <= a.length; i++) {
    const from = Math.max(1, i - max);
    const to = Math.min(n, i + max);
    // The cells beside the band, read by this row and the next, stand for "too far".
    cur[from - 1] = from === 1 ? Math.min(i, over) : over;
    if (to < n) cur[to + 1] = over;
    let rowMin = cur[from - 1]!;
    const letter = a.charCodeAt(i - 1);
    for (let j = from; j <= to; j++) {
      const other = b.charCodeAt(j - 1);
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (letter === other ? 0 : 1));
      if (i > 1 && j > 1 && letter === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === other) {
        v = Math.min(v, prev2[j - 2]! + 1);
      }
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return over;
    [prev2, prev, cur] = [prev, cur, prev2];
  }
  return Math.min(prev[n]!, over);
}

/** Edits a word of this length may carry and still count: none for 3 letters or fewer. */
function allowedEdits(len: number): number {
  if (len <= 3) return 0;
  if (len <= 5) return 1;
  if (len <= 8) return 2;
  return 3;
}

/** How well one query word matches one candidate word, 0 to 1. */
function wordScore(q: string, c: string): number {
  if (q === c) return 1;
  if (c.startsWith(q)) return q.length >= 2 ? 0.92 : 0.7;
  const allowed = allowedEdits(q.length);
  // A query word a little longer than the candidate's ("microsofts"), a little less for each letter past the first, so
  // a name one swapped letter away ("goolge" for Google) stays above a shorter one the query only runs past ("Gool").
  if (q.startsWith(c) && c.length >= 3 && c.length >= q.length - allowed) return 0.85 - 0.05 * (q.length - c.length - 1);
  if (allowed === 0) return 0;
  const d = editDistance(q, c, allowed);
  let best = d <= allowed ? 1 - d / Math.max(q.length, c.length) : 0;
  // A typo in a word still being typed: the query against the candidate's start.
  if (c.length > q.length) {
    const dp = editDistance(q, c.slice(0, q.length), allowed);
    if (dp <= allowed) best = Math.max(best, (1 - dp / q.length) * 0.9);
  }
  return best;
}

/** A query that is a whole word of the name, and one that only opens a word. */
const WHOLE_WORD = 0.95;
const WORD_START = 0.85;

/** The most the letters-only reading gives, less the share of the letters that differ. */
const LETTERS_ONLY = 0.85;

/**
 * fuzzyScore for one query against many names, all already through normalizeText. A word of the names is compared with
 * a word of the query once, however many names carry it: "it solutions" was compared with "inc" and "llc" for each of
 * 60,000 employers, and held the process for 0.2 s (Dec 27 2026). `min`: the least score the caller keeps; a name that
 * can't reach it gets some score below it.
 */
export function scorerFor(nq: string, min = 0): (nc: string) => number {
  const qWords = nq.split(" ").map((word) => ({ word, scores: new Map<string, number>() }));
  const cq = nq.replace(/ /g, "");
  const byLetters = (d: number) => (1 - d / cq.length) * LETTERS_ONLY;

  return (nc) => {
    if (!nq || !nc) return 0;
    if (nc === nq) return 1;

    // Contained at the start of a word: the strongest partial match. A whole word
    // (its plural included: "nurse" is "Nurses", not "Nursery") is a clearly
    // better match than the same letters opening a longer word, by more than the
    // filing-count weight can make up, so "nurse" finds a nursing job and not a
    // busier farm job "in a nursery".
    const inside = nc.indexOf(` ${nq}`);
    const at = nc.startsWith(nq) ? 0 : inside >= 0 ? inside + 1 : -1;
    if (at >= 0) {
      const wholeWord = /^(?:es|s)?(?: |$)/.test(nc.slice(at + nq.length));
      return (wholeWord ? WHOLE_WORD : WORD_START) + 0.05 * (nq.length / nc.length);
    }

    // Word by word.
    const cWords = nc.split(" ");
    let weighted = 0;
    let weight = 0;
    for (const { word, scores } of qWords) {
      let best = 0;
      for (const cw of cWords) {
        let s = scores.get(cw);
        if (s === undefined) scores.set(cw, (s = wordScore(word, cw)));
        if (s > best) best = s;
        if (best === 1) break;
      }
      weighted += best * word.length;
      weight += word.length;
    }
    const byWord = weight > 0 ? weighted / weight : 0;

    // Letters only, against the candidate's start.
    if (cq.length < 3) return byWord;
    const cc = cWords.join("");
    if (cc.startsWith(cq)) return Math.max(byWord, 0.9);
    // Only a distance that would raise the score, and to `min` at least, is worked out.
    let allowed = allowedEdits(cq.length);
    while (allowed > 0 && byLetters(allowed) < Math.max(byWord, min)) allowed -= 1;
    if (allowed === 0) return byWord;
    const d = editDistance(cq, cc.slice(0, cq.length), allowed);
    return d <= allowed ? byLetters(d) : byWord;
  };
}

/** How close a candidate is to a query, 0 (nothing alike) to 1 (the same). */
export function fuzzyScore(query: string, candidate: string): number {
  return scorerFor(normalizeText(query))(normalizeText(candidate));
}

/**
 * How well a query matches a record of several fields when EVERY word of the
 * query has to be found: each word's best score across the fields, and the
 * weakest of those. 0 when any word matches nothing. The app's case searches
 * use it, where "acme devops" must find an Acme case about DevOps and never
 * every Acme case.
 */
export function everyWordScore(query: string, fields: readonly (string | null | undefined)[]): number {
  const words = normalizeText(query).split(" ").filter(Boolean);
  const texts = fields.filter((f): f is string => typeof f === "string" && f.length > 0).map(normalizeText);
  if (words.length === 0 || texts.length === 0) return 0;
  let weakest = 1;
  for (const w of words) {
    let best = 0;
    const scoreOf = scorerFor(w);
    for (const t of texts) {
      const sc = scoreOf(t);
      if (sc > best) best = sc;
      if (best === 1) break;
    }
    if (best < weakest) weakest = best;
    if (weakest === 0) return 0;
  }
  return weakest;
}

/**
 * Where typed letters, spaces taken out, open a run of a name's words also read without spaces: whether the run
 * starts at the name's first word, and whether it ends where a word ends. Null when no run of words starts with them,
 * or for a single letter. "h1b" opens "h 1b"; "ear" doesn't open "the arm", though "thearm" holds it.
 */
export function opensWordRun(letters: string, words: readonly string[]): { first: boolean; whole: boolean } | null {
  if (letters.length < 2) return null;
  for (let k = 0; k < words.length; k++) {
    let joined = "";
    for (let m = k; m < words.length && joined.length < letters.length; m++) joined += words[m];
    if (joined.startsWith(letters)) return { first: k === 0, whole: joined.length === letters.length };
  }
  return null;
}

/**
 * THE PLAIN SEARCH (D14): whether a record's fields hold what was typed, the rule every list filters by (a table, the
 * article and changelog listings, the debarments, a picker, the admin's lists). Text is read as normalizeText reads it
 * (case, accents and punctuation gone, "&" as "and"), and a record matches in any of three ways:
 *
 * - the typed text as one run, anywhere ("vel" finds Developers): what every list matched before, so no row a plain
 *   case-insensitive substring found is ever hidden;
 * - every typed word opening a word, in any order and any field ("devops acme" finds an Acme case about DevOps);
 * - the typed letters run together opening a run of words written with gaps ("h1b" finds "H-1B").
 *
 * A word inside a longer word counts only in the first way, so "employer 0001" finds Employer 00010 and not
 * Employer 00001. A search of nothing, or of punctuation only, keeps everything.
 * src/lib/__tests__/one-home-per-rule.test.ts fails a list that matches typed words its own way.
 */
export function hasEveryWord(query: string, fields: readonly (string | null | undefined)[]): boolean {
  const nq = normalizeText(query);
  if (!nq) return true;
  const text = fields
    .filter((f): f is string => typeof f === "string" && f.length > 0)
    .map(normalizeText)
    .join(" ");
  if (!text) return false;
  if (text.includes(nq)) return true;
  const words = text.split(" ");
  if (nq.split(" ").every((w) => words.some((t) => t.startsWith(w)))) return true;
  return opensWordRun(nq.replace(/ /g, ""), words) !== null;
}

export interface Ranked<T> {
  item: T;
  score: number;
  /** From a weighted index: the score with the item's weight applied, what the order follows. */
  weighted?: number;
}

export interface RankOptions {
  /** Most results to return. */
  limit?: number;
  /** Lowest score that counts as a match. */
  min?: number;
}

const DEFAULT_LIMIT = 5;
/** The lowest score that counts as a match: two typos in a six-letter word still pass. */
export const FUZZY_MATCH_MIN = 0.65;

/**
 * The items closest to a query, best first; ties keep the input order (which
 * callers use to put the busier employer first). An item can carry several
 * texts (a page's title and its address): the best one counts.
 */
export function rankFuzzy<T>(
  query: string,
  items: readonly T[],
  text: (item: T) => string | readonly string[],
  { limit = DEFAULT_LIMIT, min = FUZZY_MATCH_MIN }: RankOptions = {},
): Ranked<T>[] {
  const nq = normalizeText(query);
  if (!nq) return [];
  const scoreOf = scorerFor(nq, min);
  const out: (Ranked<T> & { i: number })[] = [];
  items.forEach((item, i) => {
    const t = text(item);
    const texts = typeof t === "string" ? [t] : t;
    let score = 0;
    for (const s of texts) score = Math.max(score, scoreOf(normalizeText(s)));
    if (score >= min) out.push({ item, score, i });
  });
  out.sort((a, b) => b.score - a.score || a.i - b.i);
  return out.slice(0, limit).map(({ item, score }) => ({ item, score }));
}

/** The letter triplets of a run-together name, each once. */
function trigrams(compact: string): string[] {
  const out = new Set<string>();
  for (let i = 0; i + 3 <= compact.length; i++) out.add(compact.slice(i, i + 3));
  return [...out];
}

/** Lets the event loop run whatever is waiting before the next slice of work. */
function yieldToLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** A triplet in more than this share of names says little about which one. */
const COMMON_GRAM_SHARE = 0.08;

/** A query word this short or shorter also reaches names by its first or last triplet alone (candidates, below). */
const SHORT_WORD = 8;
/** In a small list every triplet is "common" by share: up to this many names still count as few. */
const SHORT_WORD_FLOOR = 200;

/**
 * A prebuilt index for a long list (hundreds of thousands of names).
 *
 * CANDIDATES BY LETTER TRIPLETS. Each name is indexed by the three-letter runs
 * of its letters with the spaces taken out, and a query is scored only against
 * names sharing at least a third of its own triplets. A typo changes at most
 * three of a word's triplets and leaves the rest, and a name typed with spaces
 * it doesn't have ("j p morgan") keeps every one of them. Triplets carried by
 * a large share of names ("inc", "llc") are set aside when the query has
 * rarer ones.
 *
 * WEIGHT. Given a `weight` (an employer's filings), equally close names are
 * told apart by it, and a slightly closer name with almost no filings gives way
 * to a much busier one: someone typing "amazn" means Amazon, not the two-filing
 * "AmazngCleaning" that happens to start with those letters.
 */
export class FuzzyIndex<T> {
  private readonly entries: { item: T; norm: string; boost: number }[] = [];
  private readonly postings = new Map<string, Int32Array>();
  private lists: Map<string, number[]> | null = new Map();

  constructor(
    items: readonly T[],
    private readonly text: (item: T) => string,
    private readonly weight?: (item: T) => number,
  ) {
    this.add(items);
    this.seal();
  }

  /**
   * The same index, built a slice at a time with the event loop let go
   * between slices, for a list large enough that building it in one go would
   * hold up everything else the process is doing.
   */
  static async build<T>(
    items: readonly T[],
    text: (item: T) => string,
    weight?: (item: T) => number,
    { chunk = 5000 }: { chunk?: number } = {},
  ): Promise<FuzzyIndex<T>> {
    const index = new FuzzyIndex<T>([], text, weight);
    index.lists = new Map();
    for (let i = 0; i < items.length; i += chunk) {
      index.add(items.slice(i, i + chunk));
      await yieldToLoop();
    }
    const grams = [...index.lists.entries()];
    index.lists = null;
    for (let i = 0; i < grams.length; i += chunk) {
      for (const [g, l] of grams.slice(i, i + chunk)) index.postings.set(g, Int32Array.from(l));
      await yieldToLoop();
    }
    return index;
  }

  private add(items: readonly T[]): void {
    const lists = this.lists;
    if (!lists) throw new Error("FuzzyIndex is sealed");
    for (const item of items) {
      const i = this.entries.length;
      const norm = normalizeText(this.text(item));
      for (const g of trigrams(norm.replace(/ /g, ""))) {
        let l = lists.get(g);
        if (!l) lists.set(g, (l = []));
        l.push(i);
      }
      // From 0.85 for a name with one filing to 1 at about 3,000.
      const w = this.weight ? Math.max(0, this.weight(item)) : 0;
      const boost = this.weight ? 0.85 + 0.15 * Math.min(1, Math.log10(1 + w) / 3.5) : 1;
      this.entries.push({ item, norm, boost });
    }
  }

  private seal(): void {
    if (!this.lists) return;
    for (const [g, l] of this.lists) this.postings.set(g, Int32Array.from(l));
    this.lists = null;
  }

  get size(): number {
    return this.entries.length;
  }

  private candidates(nq: string): Iterable<number> {
    const cq = nq.replace(/ /g, "");
    // Too short for triplets: names with a word starting with the query.
    if (cq.length < 3) {
      const out: number[] = [];
      this.entries.forEach((e, i) => {
        if (e.norm.startsWith(nq) || e.norm.includes(` ${nq}`)) out.push(i);
      });
      return out;
    }
    const grams = trigrams(cq)
      .map((g) => ({ g, list: this.postings.get(g) }))
      .filter((x): x is { g: string; list: Int32Array } => x.list !== undefined);
    if (grams.length === 0) return [];
    const common = this.entries.length * COMMON_GRAM_SHARE;
    const rare = grams.filter((x) => x.list.length <= common);
    const used = rare.length >= 2 ? rare : grams;
    const need = Math.max(1, Math.ceil(trigrams(cq).length / 3) - (grams.length - used.length));
    const counts = new Uint16Array(this.entries.length);
    const hit: number[] = [];
    for (const { list } of used) {
      for (let k = 0; k < list.length; k++) {
        const id = list[k]!;
        if (counts[id] === 0) hit.push(id);
        counts[id] = counts[id]! + 1;
      }
    }
    const out = hit.filter((id) => counts[id]! >= need);
    // One short word: a single swap or change in its middle breaks three of a six-letter word's four triplets, so the
    // third above can't be met ("goolge" shares only "goo" with Google). Names sharing its first or last triplet are
    // scored too, when that triplet isn't one most names carry.
    if (!nq.includes(" ") && cq.length <= SHORT_WORD) {
      const seen = new Set(out);
      for (const g of [cq.slice(0, 3), cq.slice(-3)]) {
        const list = this.postings.get(g);
        if (!list || list.length > Math.max(common, SHORT_WORD_FLOOR)) continue;
        for (let k = 0; k < list.length; k++) {
          const id = list[k]!;
          if (!seen.has(id)) {
            seen.add(id);
            out.push(id);
          }
        }
      }
    }
    return out;
  }

  search(query: string, { limit = DEFAULT_LIMIT, min = FUZZY_MATCH_MIN }: RankOptions = {}): Ranked<T>[] {
    const nq = normalizeText(query);
    if (!nq) return [];
    const out: { item: T; score: number; rank: number; i: number }[] = [];
    const scoreOf = scorerFor(nq, min);
    for (const i of this.candidates(nq)) {
      const e = this.entries[i]!;
      const score = scoreOf(e.norm);
      if (score >= min) out.push({ item: e.item, score, rank: score * e.boost, i });
    }
    out.sort((a, b) => b.rank - a.rank || a.i - b.i);
    return out.slice(0, limit).map(({ item, score, rank }) => ({ item, score, weighted: rank }));
  }
}
