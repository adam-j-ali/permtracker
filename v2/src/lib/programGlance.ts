/**
 * Every program at a glance (/perm-by-the-numbers): one figure for each program the site follows, in the order a
 * person's road meets them, each dated and each opening the program's own page.
 *
 * Each figure is the one its own page leads with, worked out by that page's own rule from the same read (the reads are
 * in src/lib/db/programGlance.ts): this module only picks it out and words it, so the board and the page never differ.
 * A tile whose read failed keeps its place and says the figure couldn't be read; a source that holds nothing yet leaves
 * its tile out. Plain module, no reads.
 */

import { longDate, monthYear } from "@convex/lib/months";
import { withIoeNumbers } from "@convex/lib/receiptWords";
import type { Cutoff } from "@/lib/perm";
import { cutoffGap, cutoffLabel, gapLabel } from "@/lib/bulletinNext";
import { formatDay } from "@/lib/dolFormat";
import { formatInt, formatPercent } from "@/lib/format";
import type { H1bYear } from "@/lib/h1bLottery";
import { perRegistrationRate } from "@/lib/h1bLottery";
import type { NvcWaitingListDoc } from "@/lib/nvcWaitingList";
import { postedRange, type OfficeTimes } from "@/lib/postedOffices";
import type { WaitMonth } from "@/lib/pwdNow";
import type { PwdLine } from "@/lib/pwdLine";
import { monthsPhrase, pickFormRow, rankOffices, splitOffices, type OfficeRow } from "@/lib/uscisQuarterlyShape";
import { FEATURED, cellKey, waitBarDays, waitWords, type WaitCell } from "@/lib/visaWaits";

/** One tile: a program, its figure and where it goes. */
export interface GlanceTile {
  /** The tile's element id, "glance-" and the program. */
  id: string;
  /** The program, named above the figure. */
  program: string;
  /** The figure; absent on a tile whose read failed. */
  figure?: string;
  /** What the figure is, after it. */
  claim: string;
  /** One short line of context. */
  sub?: string;
  /** Whose figure it is and when it was true. */
  when?: string;
  /** A median wait in months, drawn on the section's one scale; only figures that are a typical wait carry it. */
  months?: number;
  href: string;
  label: string;
}

/** A read as the glance takes it: its value, or a failure the tile says out loud. */
export type Read<T> = { ok: true; value: T } | { ok: false };

export const UNREAD_SUB = "The figure couldn't be read just now.";

/** A month is 30.4375 days on average: how a wait in days goes on a scale of months (src/lib/db/officialHeadlines.ts). */
export const DAYS_A_MONTH = 30.4375;

type Base = Pick<GlanceTile, "id" | "program" | "claim" | "href" | "label">;

/**
 * A tile from its read: the figure when the read holds one, the "couldn't be read" tile when it failed, and nothing
 * when the source holds nothing yet.
 */
export function glanceTile<T>(read: Read<T>, base: Base, build: (value: T) => Partial<GlanceTile> | null): GlanceTile | null {
  if (!read.ok) return { ...base, sub: UNREAD_SUB };
  const got = build(read.value);
  return got ? { ...base, ...got } : null;
}

// --- DOL: what the PERM board already reads -----------------------------------------------------------------------

export function pwdTile(line: PwdLine | null): GlanceTile | null {
  return glanceTile({ ok: true, value: line }, {
    id: "glance-pwd",
    program: "Wage request",
    claim: "DOL's wait for a PERM wage determination now",
    href: "/pwd-cases",
    label: "Wage requests",
  }, (l) =>
    l
      ? {
          figure: `${formatInt(l.waitDays)} days`,
          sub: `DOL is deciding requests filed on ${longDate(l.day)}.`,
          when: `Our check of DOL's case status, ${longDate(l.asOf)}`,
          months: l.waitDays / DAYS_A_MONTH,
        }
      : null,
  );
}

export function permTile(wait: WaitMonth | null): GlanceTile | null {
  return glanceTile({ ok: true, value: wait }, {
    id: "glance-perm",
    program: "PERM",
    claim: "from filing to decision, the median",
    href: "/perm-queue",
    label: "PERM backlog",
  }, (w) =>
    w && monthYear(w.m)
      ? {
          figure: `${formatInt(w.p50)} days`,
          sub: `Over the ${formatInt(w.n)} cases DOL decided that month.`,
          when: `DOL's decisions in ${monthYear(w.m)}`,
          months: w.p50 / DAYS_A_MONTH,
        }
      : null,
  );
}

/** H-2B wage requests: the month DOL's own processing-times page says it's deciding (the seasonal board's rule). */
export function h2bTile(queue: { month: string | null; asOf: string | null } | null): GlanceTile | null {
  return glanceTile({ ok: true, value: queue }, {
    id: "glance-h2b",
    program: "H-2B",
    claim: "the month of H-2B wage requests DOL is deciding",
    href: "/seasonal-cases",
    label: "H-2A, H-2B or CW-1 filings",
  }, (q) =>
    q?.month && monthYear(q.month)
      ? { figure: monthYear(q.month)!, when: q.asOf ? `DOL's processing times page, ${longDate(q.asOf) ?? q.asOf}` : "DOL's processing times page" }
      : null,
  );
}

// --- USCIS's quarterly workbook: one read, many programs ----------------------------------------------------------

/** The rows of the newest quarter a tile needs, as src/lib/db/uscisQuarterly.ts returns them. */
export interface QuarterRow {
  form: string;
  title: string;
  received: number | null;
  completed: number | null;
  pending: number | null;
  medianMonths: number | null;
}
export interface Quarter {
  quarterEnd: string;
  forms: readonly QuarterRow[];
}

/** A row of the quarter by its form and its title, the USCIS processing times page's own pick. */
export const quarterRow = (q: Quarter, form: string, spec: { contains?: string; equals?: string } = {}): QuarterRow | null =>
  pickFormRow(q.forms, { form, ...spec });

const quarterWhen = (q: Quarter) => `USCIS, the quarter to ${longDate(q.quarterEnd) ?? q.quarterEnd}`;
const pendingSub = (r: QuarterRow) => (r.pending !== null ? `${formatInt(r.pending)} pending at the quarter's end.` : undefined);

/** A tile whose figure is one row's median months. */
function medianTile(read: Read<Quarter | null>, base: Base, form: string, spec: { contains?: string; equals?: string } = {}, sub?: (r: QuarterRow, q: Quarter) => string | undefined): GlanceTile | null {
  return glanceTile(read, base, (q) => {
    const r = q ? quarterRow(q, form, spec) : null;
    if (!q || !r || r.medianMonths === null || r.medianMonths <= 0) return null;
    return { figure: monthsPhrase(r.medianMonths), sub: sub ? sub(r, q) : pendingSub(r), when: quarterWhen(q), months: r.medianMonths };
  });
}

export const i140Tile = (read: Read<Quarter | null>) =>
  medianTile(read, { id: "glance-i140", program: "I-140", claim: "USCIS's median for an I-140, filing to decision", href: "/uscis-processing-times/i-140", label: "I-140 processing time" }, "I-140");

export const i485Tile = (read: Read<Quarter | null>) =>
  medianTile(read, { id: "glance-i485", program: "I-485", claim: "USCIS's median for an employment-based I-485", href: "/uscis-processing-times/i-485", label: "I-485 processing time" }, "I-485", { contains: "(Employment)" });

export const eadTile = (read: Read<Quarter | null>) =>
  medianTile(read, { id: "glance-ead", program: "Work permit", claim: "USCIS's median for an I-765 filed with a pending I-485", href: "/uscis-processing-times/i-765", label: "I-765 processing time" }, "I-765", { contains: "Adjustment" });

export const i129Tile = (read: Read<Quarter | null>) =>
  medianTile(read, { id: "glance-i129", program: "I-129", claim: "USCIS's median for a temporary worker petition (H-1B, L-1, O-1 and more)", href: "/uscis-processing-times/i-129", label: "I-129 processing time" }, "I-129", { equals: "Petition for a Nonimmigrant Worker" });

export const familyTile = (read: Read<Quarter | null>) =>
  medianTile(
    read,
    { id: "glance-i130", program: "Family I-130", claim: "USCIS's median for a US citizen's spouse, parent or child under 21", href: "/uscis-processing-times/i-130", label: "I-130 processing time" },
    "I-130",
    { contains: "(Immediate Relative)" },
    (_r, q) => {
      const other = quarterRow(q, "I-130", { contains: "(All Other Relative)" });
      return other?.medianMonths ? `${monthsPhrase(other.medianMonths)} for every other relative${other.pending !== null ? `, with ${formatInt(other.pending)} pending` : ""}.` : undefined;
    },
  );

export const tpsTile = (read: Read<Quarter | null>) =>
  medianTile(read, { id: "glance-tps", program: "TPS", claim: "USCIS's median for a TPS application", href: "/tps", label: "TPS countries and dates" }, "I-821");

export const dacaTile = (read: Read<Quarter | null>) =>
  medianTile(
    read,
    { id: "glance-daca", program: "DACA", claim: "USCIS's median for a DACA request it decided", href: "/daca", label: "DACA renewal" },
    "I-821D",
    {},
    // The hub's own note under the row (src/app/(site)/(public)/uscis-processing-times/page.tsx, DACA_LINES).
    () => "USCIS accepts first-time requests but doesn't process them, as its DACA page says (last updated January 24, 2025).",
  );

export const n400Tile = (read: Read<Quarter | null>) =>
  medianTile(read, { id: "glance-n400", program: "Citizenship", claim: "USCIS's median for an N-400", href: "/uscis-processing-times/n-400", label: "N-400 processing time" }, "N-400", { equals: "Application for Naturalization" });

/** Asylum at USCIS: USCIS prints no usable median for the I-589, so the figure is the pile it holds. */
export const asylumTile = (read: Read<Quarter | null>) =>
  glanceTile(read, { id: "glance-asylum", program: "Asylum", claim: "asylum applications pending at USCIS", href: "/tools/asylum-clock", label: "Asylum work permit clock" }, (q) => {
    const r = q ? quarterRow(q, "I-589") : null;
    if (!q || !r || r.pending === null) return null;
    return {
      figure: formatInt(r.pending),
      sub: r.completed !== null && r.received !== null ? `In the quarter USCIS decided ${formatInt(r.completed)} and took in ${formatInt(r.received)}.` : undefined,
      when: quarterWhen(q),
    };
  });

// --- USCIS: the other reads ---------------------------------------------------------------------------------------

/** USCIS's posted time for a row, at the offices posting it now (the posted-time pages' lead, src/lib/postedTimePage.ts). */
export function postedTile(read: Read<OfficeTimes | null>, base: Base, premiumDays: number): GlanceTile | null {
  return glanceTile(read, base, (t) =>
    t && t.now.length > 0
      ? {
          figure: postedRange(t.now),
          sub: `The time USCIS finished 8 in 10 within. Premium processing: ${premiumDays} business days.`,
          when: `USCIS's posting of ${longDate(t.published) ?? t.published}`,
        }
      : null,
  );
}

/** The busiest field office by employment-based I-485s pending (the field office page's first ranking). */
export function officesTile(read: Read<{ quarterEnd: string; offices: OfficeRow[]; total: OfficeRow | null } | null>): GlanceTile | null {
  return glanceTile(read, { id: "glance-offices", program: "Field offices", claim: "employment-based I-485s pending at the busiest field office", href: "/i485-by-field-office", label: "I-485 by field office" }, (d) => {
    const top = d ? rankOffices(splitOffices(d.offices).fieldOffices, "empPending", 1)[0] : undefined;
    if (!d || !top || top.empPending === null) return null;
    return {
      figure: formatInt(top.empPending),
      sub: `At ${top.office}, ${top.state}.${d.total?.empPending != null ? ` Every office together: ${formatInt(d.total.empPending)}.` : ""}`,
      when: `USCIS, the quarter to ${longDate(d.quarterEnd) ?? d.quarterEnd}`,
    };
  });
}

/** Approved petitions waiting for a visa number, every category (the awaiting-visa page's first figure). */
export function awaitingTile(read: Read<{ asOf: string; total: number | null; india: number | null } | null>): GlanceTile | null {
  return glanceTile(read, { id: "glance-awaiting", program: "Visa availability", claim: "approved petitions waiting for a visa number", href: "/i140-awaiting-visa", label: "I-140s awaiting a visa" }, (d) =>
    d && d.total !== null
      ? {
          figure: formatInt(d.total),
          sub: d.india !== null ? `${formatInt(d.india)} of them for people born in India.` : undefined,
          when: `USCIS's count, ${monthYear(d.asOf) ?? d.asOf}`,
        }
      : null,
  );
}

/** The month USCIS has decided at least half of, for I-485s with IOE numbers in our sample (the receipt blocks page's lede). */
export function receiptsTile(read: Read<{ month: string; asOf: string } | null>): GlanceTile | null {
  return glanceTile(read, { id: "glance-receipts", program: "Receipts", claim: `the newest month USCIS has decided at least half of, for ${withIoeNumbers("I-485s")}`, href: "/uscis-receipt-blocks", label: "USCIS receipt blocks" }, (d) =>
    d && monthYear(d.month) ? { figure: monthYear(d.month)!, when: `Our sample of USCIS's case status, ${formatDay(d.asOf) ?? d.asOf}` } : null,
  );
}

// --- State ---------------------------------------------------------------------------------------------------------

/** The EB-2 final action date for the rest of the world, with India's beside it (the bulletin pages' lines). */
export function bulletinTile(read: Read<{ month: string; worldwide: Cutoff | null; india: Cutoff | null } | null>): GlanceTile | null {
  return glanceTile(read, { id: "glance-bulletin", program: "Visa bulletin", claim: "EB-2 final action date, rest of the world", href: "/visa-bulletin", label: "Visa bulletin" }, (b) => {
    if (!b || !b.worldwide) return null;
    const gap = b.india ? cutoffGap(b.month, b.india) : null;
    return {
      figure: cutoffLabel(b.worldwide),
      sub: b.india ? `For India: ${cutoffLabel(b.india)}${gap ? ` (${gapLabel(gap)} behind)` : ""}.` : undefined,
      when: `The ${monthYear(b.month) ?? b.month} bulletin`,
    };
  });
}

/** Approved cases waiting for an immigrant visa at the National Visa Center (State's yearly count). */
export function nvcTile(read: Read<NvcWaitingListDoc | null>): GlanceTile | null {
  return glanceTile(read, { id: "glance-nvc", program: "NVC", claim: "people on the immigrant visa waiting list", href: "/nvc-waiting-list", label: "NVC waiting list" }, (doc) => {
    const newest = doc ? [...doc.series].sort((a, z) => a.asOf.localeCompare(z.asOf)).at(-1) : undefined;
    if (!newest) return null;
    return {
      figure: formatInt(newest.ALL),
      sub: `${formatInt(newest.E)} of them employment-based. Consular cases only.`,
      when: `State's count, ${longDate(newest.asOf) ?? newest.asOf}`,
    };
  });
}

/** Consulates scheduling employment interviews on time (src/lib/db/officialHeadlines.ts, consular), with the pause. */
export function consulatesTile(
  read: Read<{ asOf: string; caughtUp: number; listed: number } | null>,
  pause: { since: string; checked: string } | null,
): GlanceTile | null {
  return glanceTile(read, { id: "glance-consulates", program: "Consulates", claim: "consulates scheduling employment cases on time", href: "/consular-posts", label: "Consulates" }, (d) =>
    d && d.listed > 0
      ? {
          figure: `${formatInt(d.caughtUp)} of ${formatInt(d.listed)}`,
          sub: pause ? `Immigrant visa interviews have been paused since ${pause.since}, by our check of ${longDate(pause.checked) ?? pause.checked}.` : undefined,
          when: `State's scheduling table, ${longDate(d.asOf) ?? d.asOf}`,
        }
      : null,
  );
}

/** The work visa column (H, L, O, P and Q), its next interview: the visa wait page's WORK. */
const WORK_NEXT = "H,L,O,P,Q|next";

/** The longest wait for a work visa interview in India (the visa wait page's first figure). */
export function visaWaitTile(read: Read<{ reading: string; newest: readonly WaitCell[] } | null>): GlanceTile | null {
  return glanceTile(read, { id: "glance-visa-waits", program: "Visa interviews", claim: "the longest wait for a work visa interview in India", href: "/visa-wait-times", label: "Visa interview waits" }, (d) => {
    if (!d) return null;
    // The page's rule: India's consulates in its own order, each one's next work visa interview, the longest first.
    const work = new Map(d.newest.filter((c) => cellKey(c) === WORK_NEXT).map((c) => [c.post, c]));
    const shown = (FEATURED.find((g) => g.country === "India")?.posts ?? []).flatMap((p) => {
      const c = work.get(p);
      return c && waitBarDays(c) !== null ? [c] : [];
    });
    const longest = [...shown].sort((a, b) => (waitBarDays(b) ?? 0) - (waitBarDays(a) ?? 0))[0];
    if (!longest) return null;
    return { figure: waitWords(longest), sub: `At ${longest.post}.`, when: `State's table, ${longDate(d.reading) ?? d.reading}` };
  });
}

// --- Other roads ---------------------------------------------------------------------------------------------------

export function lcaTile(read: Read<{ pending: number; asOf: string | null } | null>): GlanceTile | null {
  return glanceTile(read, { id: "glance-lca", program: "H-1B LCA", claim: "LCAs waiting at DOL", href: "/lca-cases", label: "H-1B LCAs" }, (s) =>
    s && s.asOf && formatDay(s.asOf)
      ? { figure: formatInt(s.pending), sub: "DOL has seven working days to certify each one.", when: `Our check of DOL's case status, ${formatDay(s.asOf)}` }
      : null,
  );
}

export function lotteryTile(year: H1bYear | undefined, revised: string): GlanceTile | null {
  return glanceTile({ ok: true, value: year }, { id: "glance-lottery", program: "H-1B lottery", claim: "of eligible registrations selected", href: "/h1b-lottery-odds", label: "H-1B lottery odds" }, (y) =>
    y
      ? {
          figure: formatPercent(perRegistrationRate(y), 1),
          sub: `${formatInt(y.selected)} of ${formatInt(y.eligible)} for the FY${y.fy} cap.`,
          when: `USCIS's table, revised ${longDate(revised) ?? revised}`,
        }
      : null,
  );
}

export function courtsTile(read: Read<{ asOf: string; pending: number } | null>): GlanceTile | null {
  return glanceTile(read, { id: "glance-courts", program: "Immigration courts", claim: "cases waiting in the immigration courts", href: "/immigration-courts", label: "Immigration court backlog" }, (d) =>
    d ? { figure: formatInt(d.pending), when: `The Justice Department's case file, ${longDate(d.asOf) ?? d.asOf}` } : null,
  );
}

export function timelinesTile(read: Read<{ today: string; cases: number; greenCards30: number } | null>): GlanceTile | null {
  return glanceTile(read, { id: "glance-timelines", program: "Timelines", claim: "green card timelines people reported, each person once", href: "/green-card-timelines", label: "Reported green card timelines" }, (d) =>
    d && d.cases > 0
      ? {
          figure: formatInt(d.cases),
          sub: `${formatInt(d.greenCards30)} green cards reported in the last 30 days.`,
          when: `Self-reported, counted ${longDate(d.today) ?? d.today}`,
        }
      : null,
  );
}

/** The longest wait the section's bars are drawn against, rounded up to whole half years. */
export function glanceScale(tiles: readonly GlanceTile[]): number {
  const longest = Math.max(0, ...tiles.map((t) => t.months ?? 0));
  return Math.max(6, Math.ceil(longest / 6) * 6);
}
