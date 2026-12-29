/**
 * Following one consulate's visa interview wait by email: the rules both sides read, pure. The follow is a kind of
 * posted time follow (convex/postedAlerts.ts): one row an address and target, the form `wait:<State's column>` and
 * the office the consulate's page slug, so /prefs, the one-click stop, an address move, the reminders, retention and
 * the one email a day are the same code. The figure is State's Global Visa Wait Times, as the server sends the newest
 * table (POST /visa-wait-update, scripts/visa_wait_update.py): one email when a later read prints a different figure.
 * "NA" and an empty cell are "No figure", never a zero.
 *
 * Closed until the Privacy Policy names it: the switch is the Convex env var VISA_WAIT_FOLLOW_OPEN, set with
 * `npx convex env set VISA_WAIT_FOLLOW_OPEN on`; anything but "on" is off. While off, the pages hide the form and the
 * sign-up refuses.
 */
import { countryWaitPageOfPost } from "../../src/lib/consular/countryWaitPage";
import { WAIT_COLUMNS, waitWords, type WaitCell, type WaitColumnKey } from "../../src/lib/visaWaitColumns";
import { POST_SLUG, postNameFromSlug, postSlug } from "./consularReport";
import { SITE_URL } from "./links";
import { longDate } from "./months";

export const VISA_WAIT_FOLLOW_CLOSED = "Visa wait emails aren't open yet.";

export const visaWaitFollowOpen = () => process.env.VISA_WAIT_FOLLOW_OPEN === "on";

const PREFIX = "wait:";

/** Each column as a sentence names it. */
const COLUMN_WORDS: Record<WaitColumnKey, string> = {
  "H,L,O,P,Q|next": "work visa interview wait",
  "F,M,J|next": "student visa interview wait",
  "B1/B2|next": "visitor visa interview wait",
  "B1/B2|average": "visitor visa average wait",
  "C,D,C1/D|next": "crew visa interview wait",
};

const isColumn = (x: string): x is WaitColumnKey => WAIT_COLUMNS.some((c) => c.key === x);

export interface WaitTarget {
  form: string;
  office: string;
}

export const isWaitTarget = (t: { form: string }) => t.form.startsWith(PREFIX);

export const waitForm = (column: WaitColumnKey) => `${PREFIX}${column}`;

/** A wait follow's column and consulate checked, or null for a column State doesn't print or a slug that isn't one. */
export function waitTargetOf(column: string, post: string): WaitTarget | null {
  return isColumn(column) && POST_SLUG.test(post) ? { form: waitForm(column), office: post } : null;
}

/** The column and the consulate a wait target names. */
export function waitParts(t: { form: string; office?: string }): { column: WaitColumnKey; post: string } {
  return { column: t.form.slice(PREFIX.length) as WaitColumnKey, post: t.office ?? "" };
}

/** "work visas": the column as a subject line names it. */
const COLUMN_VISAS: Record<WaitColumnKey, string> = {
  "H,L,O,P,Q|next": "work visas",
  "F,M,J|next": "student visas",
  "B1/B2|next": "visitor visas",
  "B1/B2|average": "visitor visas (last month's average)",
  "C,D,C1/D|next": "crew visas",
};

export function waitVisas(t: { form: string; office?: string }): string {
  return COLUMN_VISAS[waitParts(t).column] ?? "visas";
}

/** "work visa interview wait" and "Hyderabad": what the reader picked. */
export function waitPicks(t: { form: string; office?: string }): [string, string] {
  const { column, post } = waitParts(t);
  return [COLUMN_WORDS[column] ?? "visa interview wait", postNameFromSlug(post)];
}

/** "the work visa interview wait in Hyderabad": what a follow is about, inside a sentence. */
export function waitFollowWords(t: { form: string; office?: string }): string {
  const [what, where] = waitPicks(t);
  return `the ${what} in ${where}`;
}

/** The consulate on its country's page, or its row in the full table when it has no country. The one place a wait's link is made. */
export function waitFollowUrl(t: { form: string; office?: string }): string {
  const [, name] = waitPicks(t);
  const page = countryWaitPageOfPost(waitParts(t).post);
  return `${SITE_URL}${page ? `${page}#consulates` : `/visa-wait-times?q=${encodeURIComponent(name)}#every`}`;
}

// ---- The server's update (POST /visa-wait-update) ----

/** One consulate's figure for one column in State's newest table. */
export interface WaitReading {
  post: string;
  column: WaitColumnKey;
  /** State's own arithmetic; absent where State prints no figure. */
  days?: number;
  /** The figure in plain words, the pages' own (`waitWords`). Two different words are two different figures. */
  words: string;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ROWS = 3000;
const KINDS: ReadonlySet<string> = new Set(["value", "na", "same_day", "blank", "unread"]);

const numberOr = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && x >= 0 && x < 100_000 ? x : null);

/** One row `[post, visa_class, measure, wait_text, kind, amount, unit, bound, days]`, or null for a column not followed. */
function readingOf(row: unknown): WaitReading | null {
  if (!Array.isArray(row)) return null;
  const [post, visaClass, measure, waitText, kind, amount, unit, bound, days] = row as unknown[];
  if (typeof post !== "string" || typeof waitText !== "string" || typeof kind !== "string" || !KINDS.has(kind)) return null;
  const column = `${String(visaClass)}|${String(measure)}`;
  const slug = postSlug(post);
  if (!isColumn(column) || !POST_SLUG.test(slug)) return null;
  const cell: Pick<WaitCell, "kind" | "amount" | "unit" | "bound" | "days" | "waitText"> = {
    kind: kind as WaitCell["kind"],
    amount: numberOr(amount),
    unit: unit === "day" ? "day" : unit === "month" ? "month" : null,
    bound: bound === "under" ? "under" : null,
    days: numberOr(days),
    waitText: waitText.slice(0, 80),
  };
  const known = cell.kind === "value" || cell.kind === "same_day";
  return { post: slug, column, ...(known && cell.days !== null ? { days: cell.days } : {}), words: waitWords(cell) };
}

/** The server's body `{ reading, rows }` (State's "Last updated" day and its cells). Null for anything else. */
export function parseVisaWaitUpdate(body: unknown): { reading: string; cells: WaitReading[] } | null {
  if (typeof body !== "object" || body === null) return null;
  const { reading, rows } = body as Record<string, unknown>;
  if (typeof reading !== "string" || !DAY_RE.test(reading) || !Array.isArray(rows) || rows.length > MAX_ROWS) return null;
  const cells = rows.flatMap((r) => readingOf(r) ?? []);
  return cells.length > 0 ? { reading, cells } : null;
}

// ---- The email ----

/** A consulate's figure now against the one a follow last saw, and the day of the table each is from. */
export interface WaitChange {
  words: string;
  days?: number;
  wasWords: string;
  wasDays?: number;
  reading: string;
  wasReading: string;
}

const day = (iso: string) => longDate(iso) ?? iso;

/** Longer, shorter, or neither where a side has no figure or the days are the same. */
export function waitDirection(c: Pick<WaitChange, "days" | "wasDays">): "longer" | "shorter" | null {
  if (c.days === undefined || c.wasDays === undefined || c.days === c.wasDays) return null;
  return c.days > c.wasDays ? "longer" : "shorter";
}

/** The change in words: the new figure, the one the reader last saw, and which way it went. */
export function waitChangeWords(c: WaitChange): { now: string; than: string; was: string } {
  const none = "No figure";
  const way = waitDirection(c);
  const than =
    c.words === none
      ? `where the State Department printed ${c.wasWords} before`
      : c.wasWords === none
        ? "where the State Department printed no figure before"
        : way
          ? `${way} than ${c.wasWords} before`
          : `was ${c.wasWords} before`;
  return { now: c.words === none ? "No figure now" : c.words, than, was: c.wasWords };
}

/** The day of the table each figure is from, which an email says beside them. */
export function waitTables(c: Pick<WaitChange, "reading" | "wasReading">): string {
  return `The State Department's table of ${day(c.reading)}; the figure before is from its table of ${day(c.wasReading)}.`;
}

/** "- 2.5 months, longer than 1.5 months before. The State Department's table of ..." */
export function waitChangeLine(c: WaitChange): string {
  const w = waitChangeWords(c);
  return `- ${w.now}, ${w.than}. ${waitTables(c)}`;
}

export const WAIT_NOTE =
  "Each figure is the State Department's own, the wait for the next visa interview as its Global Visa Wait Times table prints it (the average row is the month before). State counts a month as 30 days.";
