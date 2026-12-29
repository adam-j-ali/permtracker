/**
 * Following USCIS's posted processing time by email (convex/postedAlerts.ts): the rules both sides read, pure.
 *
 * Two kinds of follow, each the figure its page prints:
 * - a form's (its page, /uscis-processing-times/<form>): every category USCIS posts for the form, each as the page's
 *   bars print it (`postedByCategory`, src/lib/uscisPosted.ts): the one figure where one office posts the category,
 *   the shortest to the longest where several do;
 * - a field office's (its page, /i485-by-field-office/<office>): one of the times USCIS posts for that office alone,
 *   its family-based I-485 time or its N-400 time (OFFICE_ROWS).
 *
 * After each posted-times load the server sends USCIS's newest posting (POST /posted-update). A figure that differs
 * from the one USCIS posted before is news, told once to each confirmed follow of it. The same figure posted again,
 * and a category USCIS prints a note for instead of a figure, say nothing.
 */
import type { FollowNewsProps } from "../../src/emails/FollowNews";
import { FORM_PAGES } from "../../src/lib/uscisForms";
import { isCenter, n400OfficeHref, officeByCode, officeHref, theOffice, type UscisOffice } from "../../src/lib/uscisOffices";
import { postedWords } from "../../src/lib/postedOffices";
import { monthsLabel, monthsPhrase } from "../../src/lib/uscisQuarterlyShape";
import { SITE_URL } from "./links";
import { longDate } from "./months";
import { isWaitTarget, waitChangeLine, waitChangeWords, waitDirection, waitFollowUrl, waitFollowWords, waitPicks, waitTables, WAIT_NOTE, type WaitChange } from "./visaWaitFollows";

/** The rows a field office's follow may read, by form: USCIS's time at that office alone, and where its page draws it. */
export const OFFICE_ROWS: ReadonlyMap<string, { subtype: string; what: string; page: (code: string) => string | null; anchor: string }> = new Map([
  ["I-485", { subtype: "131A-FAM", what: "family-based I-485s", page: officeHref, anchor: "#posted-time" }],
  ["N-400", { subtype: "160A", what: "N-400s", page: n400OfficeHref, anchor: "#posted-time" }],
]);

/** The row a form's field office follow reads, or undefined for a form USCIS posts no followed office time for. */
export const officeRow = (form: string) => OFFICE_ROWS.get(form);

/** A follow's target: a form's page, or one of a field office's times (its office code, a form in OFFICE_ROWS). */
export interface PostedTarget {
  form: string;
  office?: string;
}

const PAGE_BY_FORM = new Map(FORM_PAGES.map((p) => [p.form, p]));

/** A form with its own page, the only forms a follow may name. */
export function isPostedForm(form: string): boolean {
  return PAGE_BY_FORM.has(form);
}

/**
 * The codes a form's page lists USCIS's times under: its own, and a supplement USCIS posts as a form of its own
 * (`alsoPosted` in src/lib/uscisForms.ts). A form follow hears about every one.
 */
export function formsCovered(form: string): string[] {
  const page = PAGE_BY_FORM.get(form);
  return page ? [page.form, ...(page.alsoPosted ?? [])] : [form];
}

/** The form pages that list a posted code: its own page, and a page that lists it as a supplement. */
export function pagesListing(code: string): string[] {
  return FORM_PAGES.filter((p) => p.form === code || (p.alsoPosted ?? []).includes(code)).map((p) => p.form);
}

/** The forms a place's page offers a follow of, from the codes USCIS times there: each one's page, in the pages' order. */
export function followChoices(codes: readonly string[]): string[] {
  const offered = new Set(codes.flatMap(pagesListing));
  return FORM_PAGES.filter((p) => offered.has(p.form)).map((p) => p.form);
}

/** The follows a figure is news for: an office's row, that office's follow; a category, every form page listing it. */
export function targetsOf(r: { form: string; office?: string }): PostedTarget[] {
  return r.office !== undefined ? [{ form: r.form, office: r.office }] : pagesListing(r.form).map((form) => ({ form }));
}

/** A field office a follow may name: one on the offices list that holds interviews (a center posts neither time). */
export function followableOffice(code: string): UscisOffice | null {
  const o = officeByCode(code);
  return o && !isCenter(o) ? o : null;
}

/** A follow's form and office checked, or null when the page doesn't offer it. */
export function followTarget(form: string, office: string | undefined): PostedTarget | null {
  if (office === undefined) return isPostedForm(form) ? { form } : null;
  return officeRow(form) && followableOffice(office) ? { form, office } : null;
}

/** "the I-485", "family-based I-485s at the Houston field office", "N-400s at ...": what a follow is about, inside a sentence. */
export function followWords(t: PostedTarget): string {
  if (isWaitTarget(t)) return waitFollowWords(t);
  const o = t.office ? officeByCode(t.office) : undefined;
  return o ? `${officeRow(t.form)?.what ?? `${t.form}s`} at ${theOffice(o)}` : `the ${t.form}`;
}

/** The parts of those words the person chose, in their order: the form, and the office when they picked one. */
export function followPicks(t: PostedTarget): string[] {
  if (isWaitTarget(t)) return waitPicks(t);
  const o = t.office ? officeByCode(t.office) : undefined;
  return o ? [officeRow(t.form)?.what ?? `${t.form}s`, theOffice(o)] : [t.form];
}

/** The page a follow's figures are on, absolute, at the part that draws them. */
export function followUrl(t: PostedTarget): string {
  if (isWaitTarget(t)) return waitFollowUrl(t);
  if (t.office) {
    const row = officeRow(t.form);
    const href = row?.page(t.office) ?? null;
    return `${SITE_URL}${href ?? "/i485-by-field-office"}${href ? row!.anchor : ""}`;
  }
  const page = PAGE_BY_FORM.get(t.form);
  return `${SITE_URL}/uscis-processing-times${page ? `/${page.slug}#posted` : ""}`;
}

// ---- The server's update after each load (POST /posted-update) ----

/** One row of USCIS's newest posting, as the server sends it. */
export interface PostedRowIn {
  form: string;
  subtype: string;
  office: string;
  /** Months, the figure USCIS prints; null where it prints a note instead. */
  posted: number | null;
  postedText: string | null;
  label: string | null;
  officeLabel: string | null;
}

/** One figure a follow can hear about: a category at every office together (no `office`), or one office's row. */
export interface Reading {
  form: string;
  subtype: string;
  office?: string;
  label?: string;
  officeLabel?: string;
  /** Months: the shortest and the longest across the offices (equal where one office posts it). */
  low: number;
  high: number;
  /** Offices posting a figure for it. */
  offices: number;
  /** USCIS's own words for the figure ("2 weeks"), where one office posts it. */
  text?: string;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const CODE_RE = /^[A-Za-z0-9() .,/_-]{1,40}$/;
const MAX_ROWS = 3000;
const MAX_TEXT = 200;

const shortText = (x: unknown): string | null => (typeof x === "string" && x.trim() !== "" ? x.trim().slice(0, MAX_TEXT) : null);
const months = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && x >= 0 && x < 1000 ? x : null);

/** One row checked, or null when it isn't one. */
function rowOf(raw: unknown): PostedRowIn | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const { form, subtype, office } = r;
  if (typeof form !== "string" || typeof subtype !== "string" || typeof office !== "string") return null;
  if (!CODE_RE.test(form) || !CODE_RE.test(subtype) || !CODE_RE.test(office)) return null;
  return { form, subtype, office, posted: months(r.posted), postedText: shortText(r.postedText), label: shortText(r.label), officeLabel: shortText(r.officeLabel) };
}

/**
 * The figures a follow can hear about, from one posting's rows: each category of each form at every office together
 * (the page's bar), and each office's row in OFFICE_ROWS. A category with no figure (a note) is left out, so a
 * note in place of a figure never reads as a change.
 */
export function readingsOf(rows: readonly PostedRowIn[]): Reading[] {
  const byCategory = new Map<string, PostedRowIn[]>();
  const out: Reading[] = [];
  for (const r of rows) {
    if (r.posted === null) continue;
    const key = `${r.form}|${r.subtype}`;
    const held = byCategory.get(key);
    if (held) held.push(r);
    else byCategory.set(key, [r]);
    if (officeRow(r.form)?.subtype === r.subtype) {
      out.push({
        form: r.form,
        subtype: r.subtype,
        office: r.office,
        ...(r.label ? { label: r.label } : {}),
        ...(r.officeLabel ? { officeLabel: r.officeLabel } : {}),
        low: r.posted,
        high: r.posted,
        offices: 1,
        text: postedWords(r.postedText, r.posted),
      });
    }
  }
  for (const group of byCategory.values()) {
    const first = group[0]!;
    const figures = group.map((r) => r.posted as number);
    const label = group.find((r) => r.label)?.label;
    out.push({
      form: first.form,
      subtype: first.subtype,
      ...(label ? { label } : {}),
      low: Math.min(...figures),
      high: Math.max(...figures),
      offices: group.length,
      ...(group.length === 1 ? { text: postedWords(first.postedText, first.posted as number) } : {}),
    });
  }
  return out;
}

/**
 * The server's body, `{ published, rows }` (USCIS's posting date and its newest rows), checked and turned into the
 * figures follows hear about. Anything that isn't the shape is refused whole; a row that isn't one is left out.
 */
export function parsePostedUpdate(body: unknown): { published: string; readings: Reading[] } | null {
  if (typeof body !== "object" || body === null) return null;
  const { published, rows } = body as Record<string, unknown>;
  if (typeof published !== "string" || !DAY_RE.test(published) || !Array.isArray(rows) || rows.length > MAX_ROWS) return null;
  const kept = rows.flatMap((r) => rowOf(r) ?? []);
  if (kept.length === 0) return null;
  return { published, readings: readingsOf(kept) };
}

/** Whether a newer figure is news against the one held: a different figure, never the same one posted again. */
export function isChange(held: { low: number; high: number }, next: { low: number; high: number }): boolean {
  return held.low !== next.low || held.high !== next.high;
}

/** A figure in words: "9.5 months", USCIS's own "2 weeks", or "8 to 36 months" across several offices. */
export function figureWords(f: { low: number; high: number; text?: string }): string {
  if (f.low === f.high) return f.text ?? monthsPhrase(f.low);
  return `${monthsLabel(f.low)} to ${monthsPhrase(f.high)}`;
}

// ---- The email ----

/** One figure that changed since a follow last heard: now, before, and the postings each is from. */
export interface PostedChange {
  form: string;
  subtype: string;
  label?: string;
  low: number;
  high: number;
  offices: number;
  text?: string;
  wasLow: number;
  wasHigh: number;
  wasText?: string;
  wasPublished: string;
  changedOn: string;
}

/** One follow's part of an email: what it's about, where its figures are, the figures that changed, its stop link. */
export interface PostedNewsPart {
  target: PostedTarget;
  changes: PostedChange[];
  /** A consulate wait follow's change, in place of `changes`. */
  wait?: WaitChange;
  stop: string;
}

const day = (iso: string) => longDate(iso) ?? iso;

/** One changed figure in words: its name (an office's one figure needs none), the figure now, and the one before. */
function changeWords(c: PostedChange, office: boolean, withWhen: boolean) {
  const across = c.low !== c.high ? ` across ${c.offices} offices` : "";
  const was = figureWords({ low: c.wasLow, high: c.wasHigh, text: c.wasText });
  // Which way it went, where both postings are one figure; a range can move at one end only, so it says what it was.
  const single = c.low === c.high && c.wasLow === c.wasHigh;
  const way = !single ? "was" : c.low > c.wasLow ? "up from" : "down from";
  const when = withWhen ? ` in USCIS's ${day(c.wasPublished)} posting` : "";
  return { name: office ? null : (c.label ?? c.form), now: `${figureWords(c)}${across}`, was, than: `${way} ${was}${when}`, longer: single ? c.low > c.wasLow : null };
}

/** "- Employment-based adjustment applications: 9.5 months, up from 8 months.": one changed figure, in the plain text. */
function changeLine(c: PostedChange, office: boolean, withWhen: boolean): string {
  const w = changeWords(c, office, withWhen);
  return `- ${w.name ? `${w.name}: ` : ""}${w.now}, ${w.than}.`;
}

/** What every posted figure is. */
const EIGHT_IN_TEN = "Each figure is the time within which USCIS decided 8 cases in 10 over the past six months.";
/** A longer time is the colour of a wait, a shorter one of good news; a range that moved takes neither. */
const tintOf = (longer: boolean | null): "flat" | "aside" | "good" => (longer === null ? "flat" : longer ? "aside" : "good");

/**
 * The email for one address: every follow whose figure changed, in one message, posted times first and then visa
 * interview waits. The subject names the one follow it's about, or says there are several. Each changed figure follows
 * with the one before it.
 */
export function postedNews(parts: readonly PostedNewsPart[], prefsUrl: string, legalLine: string): { subject: string; text: string; mail: FollowNewsProps } {
  const posted = parts.filter((p) => !p.wait);
  const waits = parts.filter((p): p is PostedNewsPart & { wait: WaitChange } => p.wait !== undefined);
  const all = posted.flatMap((p) => p.changes);
  const newest = all.reduce((a, c) => (c.changedOn > a ? c.changedOn : a), "");
  const before = new Set(all.map((c) => c.wasPublished));
  const oneBefore = before.size === 1 ? [...before][0]! : null;
  const only = parts.length === 1 ? parts[0]! : null;
  const subject = only ? oneSubject(only) : waits.length === 0 ? "USCIS posted new processing times you follow" : posted.length === 0 ? "New visa interview waits you follow" : "New figures you follow";
  const lines: string[] = [];
  if (posted.length > 0) {
    lines.push(`USCIS posted new processing times on ${day(newest)}.${oneBefore ? ` Each figure before is from its ${day(oneBefore)} posting.` : ""}`, "");
    for (const p of posted) {
      lines.push(`USCIS's posted time for ${followWords(p.target)}:`);
      for (const c of p.changes) lines.push(changeLine(c, p.target.office !== undefined, oneBefore === null));
      lines.push(`See every posting on its page: ${followUrl(p.target)}`, `Stop emails about ${followWords(p.target)}: ${p.stop}`, "");
    }
  }
  if (waits.length > 0) {
    lines.push("The State Department's Global Visa Wait Times changed.", "");
    for (const p of waits) {
      lines.push(`${upperFirst(followWords(p.target))}:`, waitChangeLine(p.wait), `See the wait in ${waitPicks(p.target)[1]}: ${followUrl(p.target)}`, `Stop emails about ${followWords(p.target)}: ${p.stop}`, "");
    }
  }
  const notes = [...(posted.length > 0 ? [EIGHT_IN_TEN] : []), ...(waits.length > 0 ? [WAIT_NOTE] : [])];
  lines.push(...notes.flatMap((n) => [n, ""]), `All your email settings: ${prefsUrl}`, legalLine);
  // One figure is drawn before and after; several are a list under each follow, with that follow's page.
  const drawn = only ? drawnChange(only) : null;
  const mail: FollowNewsProps = {
    preview: drawn ? drawn.preview : posted.length > 0 ? `USCIS posted new processing times on ${day(newest)}.` : subject,
    title: subject,
    line: drawn ? drawn.line : only?.target.office && !only.wait ? `Its time for ${officeRow(only.target.form)?.what ?? `${only.target.form}s`}` : posted.length > 0 ? `Posted ${day(newest)}` : "New figures from the State Department",
    ...(drawn
      ? { change: drawn.change }
      : {
          lines: oneBefore ? [`Each figure before is from its ${day(oneBefore)} posting.`] : [],
          parts: parts.map((p) => ({
            title: p.wait ? upperFirst(followWords(p.target)) : `USCIS's posted time for ${followWords(p.target)}`,
            items: p.wait
              ? [waitItem(p.wait)]
              : p.changes.map((c) => {
                  const w = changeWords(c, p.target.office !== undefined, oneBefore === null);
                  return { tint: tintOf(w.longer), over: w.name ?? undefined, title: w.now, body: w.than };
                }),
            ...(only ? {} : { link: { href: followUrl(p.target), label: linkLabel(p) } }),
          })),
        }),
    ...(only ? { button: { href: followUrl(only.target), label: linkLabel(only) } } : {}),
    small: notes,
    why: only ? `You follow ${only.wait ? followWords(only.target) : `USCIS's posted time for ${followWords(only.target)}`}.` : waits.length === 0 ? "You follow these posted times." : "You follow these figures.",
    stops: parts.map((p) => ({ href: p.stop, label: only ? "Stop these emails" : `Stop emails about ${followWords(p.target)}` })),
    prefsUrl,
  };
  return { subject: subject.slice(0, 78), text: lines.join("\n"), mail };
}

const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const linkLabel = (p: PostedNewsPart) => (p.wait ? `See the wait in ${waitPicks(p.target)[1]}` : "See every posting");

function oneSubject(p: PostedNewsPart): string {
  if (p.wait) {
    const [what, where] = waitPicks(p.target);
    const now = p.wait.words === "No figure" ? "no figure now" : p.wait.words;
    return `New ${what} in ${where}: ${now}`;
  }
  return p.target.office
    ? `USCIS posted a new ${p.target.form} time for ${officeByCode(p.target.office)?.name ?? p.target.office}`
    : `USCIS posted ${p.changes.length > 1 ? "new times" : "a new time"} for the ${p.target.form}`;
}

/** A wait's tint follows the posted one: a longer wait is the colour of a wait, a shorter one of good news. */
function waitItem(c: WaitChange) {
  const w = waitChangeWords(c);
  const way = waitDirection(c);
  return { tint: tintOf(way === null ? null : way === "longer"), title: w.now, body: `${w.than}. ${waitTables(c)}` };
}

/** The one figure an email about one follow draws before and after, or null when it has several. */
function drawnChange(p: PostedNewsPart) {
  if (p.wait) {
    const w = waitChangeWords(p.wait);
    const way = waitDirection(p.wait);
    return {
      preview: `${w.now}, ${w.than}.`,
      line: upperFirst(followWords(p.target)),
      change: { was: w.was, wasLabel: day(p.wait.wasReading), now: w.now, nowLabel: day(p.wait.reading), tint: tintOf(way === null ? null : way === "longer") },
    };
  }
  if (p.changes.length !== 1) return null;
  const c = p.changes[0]!;
  const w = changeWords(c, p.target.office !== undefined, false);
  return {
    preview: `${w.now}, ${w.than}.`,
    line: w.name ?? `Its time for ${officeRow(p.target.form)?.what ?? `${p.target.form}s`}`,
    change: { was: w.was, wasLabel: day(c.wasPublished), now: w.now, nowLabel: day(c.changedOn), tint: tintOf(w.longer) },
  };
}
