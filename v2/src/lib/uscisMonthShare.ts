/**
 * One form's receipt month as something to share: where its online cases stand (approved, denied or closed,
 * withdrawn, still open), from the same month rows the form page prints (`monthProgress`), with the day the sample
 * is from and the address of the form page marked at that month.
 *
 * Three things travel, and two of them carry figures:
 *   - the text people paste into a chat: each part's share, its count for a month counted in full, and the day;
 *     for a form whose months mix kinds (the I-765's work permits of every category), a line saying so and the
 *     page's own figures for the kind most readers wait on (`sampleMix`), on the picture and the page as well;
 *   - the dated picture (/uscis-processing-times/<form>/<month>/share.png): a reading that says which day it's from,
 *     made fresh with the page, the same exception the PERM month picture has (lib/monthShare.ts);
 *   - the link's social card, which a platform caches for weeks, so it carries no live figure (the site's rule): the
 *     form, the month and the bar's shape, with no number and no date. `FormMonthCard` holds no text, so no figure
 *     can be passed in.
 *
 * Pure, so the unit project holds it.
 */

import { ISO_MONTH_RE, monthYear } from "@convex/lib/months";
import { IOE_NUMBERS } from "@convex/lib/receiptWords";
import { SITE_URL } from "@/lib/constants/site";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { I485_KINDS_LINE, mixesKinds } from "@/lib/i485Kinds";
import { lineSeries, quarterSlots, slotShort, type FormPage, type FormQuarterRow } from "@/lib/uscisForms";
import { isCurrent, paperOffice, waitPapers, type UscisPosted } from "@/lib/uscisPosted";
import { monthsPhrase, quarterLabel } from "@/lib/uscisQuarterlyShape";
import {
  monthProgress,
  PROGRESS_PART_WORD,
  PROGRESS_PARTS,
  progressShare,
  type MonthProgress,
  type ProgressPart,
  type SampleMonthsDoc,
} from "@/lib/uscisSample";

/** The form page, marked at one receipt month: the address every share of that month carries. */
export function formMonthPath(slug: string, month: string): string {
  return `/uscis-processing-times/${slug}/${month}`;
}

/** The id of a month's row on the form page, so a link can land on it. */
export function monthRowId(month: string): string {
  return `month-${month}`;
}

/**
 * A form's month as the page's rows count it (`monthProgress`), at any age: a link shared a year ago still draws its
 * picture once the page lists only the newest twelve. Null for a month the sample holds no ended figure for.
 */
export function formMonthRow(doc: SampleMonthsDoc, form: string, month: string): MonthProgress | null {
  return monthProgress(doc, form, Number.POSITIVE_INFINITY).find((r) => r.month === month) ?? null;
}

/** "I-765 cases filed in April 2026 (IOE numbers)": the heading of the picture, the card and the text. */
/** `numbers` is shortened for a tab title, which has 60 characters with the brand. */
export function formMonthTitle(form: string, month: string, numbers: string = IOE_NUMBERS): string {
  const label = ISO_MONTH_RE.test(month) ? monthYear(month) : null;
  if (!label) throw new Error(`not a receipt month: ${month}`);
  return `${form} cases filed in ${label} (${numbers})`;
}

/** What a month of a mixed form counts, and where the page gives one kind's own figures. */
export interface SampleMix {
  /** "Every kind of work permit counts here: asylum, ... USCIS's status page doesn't show which." */
  note: string;
  /** The page's own figures for the kind most readers wait on, as a sentence; null where it prints none. */
  pointer: string | null;
  /** The same, short enough for the dated picture. */
  short: string | null;
  /** For a form people can pay to speed up: that premium cases count too, so the newest months run ahead of a regular
   *  case. The page and the pasted text carry it whole; the picture carries `PREMIUM_SHORT`. */
  premium: string | null;
}

/** The premium line, short enough for the dated picture. */
/** True on every form that offers it: the work permit and the I-539 offer premium to some kinds only (students). */
export const PREMIUM_SHORT = "Cases with premium processing count too, so the newest months can run ahead of the rest.";

export interface SampleMixInput {
  page: Pick<FormPage, "lines" | "sampleMix">;
  /** USCIS's quarterly rows for the form, as the page reads them. */
  rows: readonly FormQuarterRow[];
  /** USCIS's posted times, as the page reads them. */
  posted: UscisPosted | null;
  /** Today, `YYYY-MM-DD` Eastern: a posting too old to stand for now is left out, as on the page. */
  today: string;
}

/** That a mixed form's month counts every kind of the form, in words; null for a form whose months hold one kind. */
export function mixNote(page: Pick<FormPage, "sampleMix">): string | null {
  const mix = page.sampleMix;
  return mix ? `Every kind of ${mix.noun} counts here: ${mix.kinds}. USCIS's status page doesn't show which.` : null;
}

/**
 * The line a mixed form's month carries (the form registry's `sampleMix`): that it counts every kind of the form, and,
 * where the page prints figures for the kind most readers here wait on (the work permit beside a pending I-485, say),
 * those figures, read from the same rows and posting the page reads: the line's newest median and USCIS's posted time.
 * Null for a form whose months hold one kind.
 */
export function sampleMix({ page, rows, posted, today }: SampleMixInput): SampleMix | null {
  const mix = page.sampleMix;
  const note = mixNote(page);
  if (!mix || !note) return null;
  const line = mix.line ? (page.lines.find((l) => l.key === mix.line) ?? null) : null;
  const premium = mix.premium ?? null;
  if (!line) return { note, pointer: null, short: null, premium };

  const now = [...lineSeries(rows, line, quarterSlots(rows))].reverse().find((p) => p.row?.medianMonths != null) ?? null;
  const median = now?.row?.medianMonths != null ? { months: monthsPhrase(now.row.medianMonths), slot: now.slot } : null;
  const papers = waitPapers(posted && isCurrent(posted, today) ? posted : null);
  const paper = mix.paper && papers ? papers[mix.paper] : null;
  if (!median && !paper) return { note, pointer: null, short: null, premium };

  const half = median ? `USCIS decided half within ${median.months} in ${quarterLabel(median.slot.fy, median.slot.quarter)}` : null;
  const most = paper && mix.paper ? `${half ? "and " : "USCIS "}posts ${paper.months} months at ${paperOffice(mix.paper, paper)} for 8 cases in 10` : null;
  const shortParts = [
    median ? `half decided within ${median.months} (${slotShort(median.slot)})` : null,
    paper ? `8 in 10 within ${paper.months} months` : null,
  ].filter(Boolean);
  return {
    note,
    pointer: `For ${line.inSentence}, ${[half, most].filter(Boolean).join(", ")}.`,
    short: `${line.label}: ${shortParts.join(", ")}, by USCIS.`,
    premium,
  };
}

export interface FormMonthPart {
  key: ProgressPart;
  word: string;
  /** The part's share of the month's cases, 0 to 1: the bar's width. */
  fraction: number;
  /** The share as the page prints it ("46%", "under 0.1%"). */
  share: string;
  /** The part's cases, for a month counted in full; null for a sampled month. */
  count: number | null;
}

export interface FormMonthShare {
  form: string;
  slug: string;
  month: string;
  /** "April 2026" */
  label: string;
  title: string;
  /** The parts that hold cases, in the bar's order. */
  parts: FormMonthPart[];
  counted: number;
  /** Every number in the month was checked. */
  full: boolean;
  /** A sampled month's approved range ("likely 44% to 48%"); null for a full count. */
  range: string | null;
  /** How many cases the figures are over, and the day: "All 85,754 cases checked ..., as of November 30, 2026." */
  basis: string;
  /** For a form whose months mix kinds: that they do, and the page's figures for one kind (`sampleMix`). */
  mix: SampleMix | null;
  /** For an I-485 month from the break on: that many of its open cases are refugee, asylum and Cuban (lib/i485Kinds). */
  kinds: string | null;
  /** The page marked at this month. */
  path: string;
  url: string;
  /** The address as the picture prints it. */
  address: string;
  /** What people paste into a chat: a line per part, the basis, and the link. */
  text: string;
  /** Everything the picture says, for anyone who can't see it. */
  alt: string;
}

export interface FormMonthShareInput {
  form: string;
  slug: string;
  row: MonthProgress;
  /** The sample's day, `YYYY-MM-DD`. */
  asOf: string;
  /** The form's mix line, from `sampleMix` over the page's own data; null or left out for a form of one kind. */
  mix?: SampleMix | null;
}

/** "Approved: 46%, 39,824 cases" for a full count; "Approved: 46%, likely 44% to 48%" for a sampled month. */
export function monthPartLine(p: FormMonthPart, range: string | null): string {
  const n = p.count === null ? null : `${formatInt(p.count)} ${p.count === 1 ? "case" : "cases"}`;
  const extra = n ?? (p.key === "approved" ? range : null);
  return `${p.word}: ${p.share}${extra ? `, ${extra}` : ""}`;
}

export function buildFormMonthShare({ form, slug, row, asOf, mix = null }: FormMonthShareInput): FormMonthShare {
  const title = formMonthTitle(form, row.month);
  const label = monthYear(row.month)!;
  if (row.counted <= 0) throw new Error(`no ${form} cases counted in ${row.month}`);
  const day = formatAsOf(asOf);
  if (!day) throw new Error(`not a day: ${asOf}`);

  const parts: FormMonthPart[] = PROGRESS_PARTS.map((key) => ({
    key,
    word: PROGRESS_PART_WORD[key],
    fraction: row[key],
    share: progressShare(row[key], row.counted),
    count: row.counts ? row.counts[key] : null,
  })).filter((p) => p.fraction > 0);
  const range = row.full ? null : `likely ${progressShare(row.approvedLow, row.counted)} to ${progressShare(row.approvedHigh, row.counted)}`;
  const cases = `${formatInt(row.counted)} ${row.counted === 1 ? "case" : "cases"}`;
  const basis = row.full
    ? `Counted over all ${cases}, as of ${day}.`
    : `Counted over ${cases}, a sample, as of ${day}.`;
  const path = formMonthPath(slug, row.month);
  const url = `${SITE_URL}${path}`;
  const kinds = mixesKinds(form, row.month) ? I485_KINDS_LINE : null;
  const mixLines = [mix?.note, mix?.premium, mix?.pointer, kinds].filter((l): l is string => Boolean(l));

  return {
    form,
    slug,
    month: row.month,
    label,
    title,
    parts,
    counted: row.counted,
    full: row.full,
    range,
    basis,
    mix,
    kinds,
    path,
    url,
    address: `permtracker.app${path}`,
    text: [title, ...parts.map((p) => monthPartLine(p, range)), basis, ...mixLines, url].join("\n"),
    alt: [
      `${title}: ${parts.map((p) => `${p.share} ${p.word.toLowerCase()}${p.count === null ? "" : ` (${formatInt(p.count)})`}`).join(", ")}${range ? `. Approved: ${range}` : ""}.`,
      basis,
      mix?.note,
      mix?.premium,
      mix?.short,
      kinds,
      "permtracker.app",
    ]
      .filter(Boolean)
      .join(" "),
  };
}

/**
 * What the link's social card draws: the form, the month, and each part's share of the bar. No words can be passed
 * in, so no figure can reach the card; the bar's shape is the only trace of the data, as a masked page card keeps
 * its charts.
 */
export interface FormMonthCard {
  form: string;
  month: string;
  fractions: Partial<Record<ProgressPart, number>>;
}

export function formMonthCard(share: Pick<FormMonthShare, "form" | "month" | "parts">): FormMonthCard {
  return {
    form: share.form,
    month: share.month,
    fractions: Object.fromEntries(share.parts.map((p) => [p.key, p.fraction])),
  };
}
