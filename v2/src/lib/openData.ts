/**
 * The open datasets: two histories this site has kept, offered as files under
 * CC BY-NC 4.0, with news, research and teaching allowed in any publication
 * (OPEN_DATA_EXTRA). CC BY 4.0 until Nov 6 2026 (owner's call, Nov 5 2026:
 * commercial reuse by written permission only); copies taken before then keep it.
 *
 * WHY THESE TWO AND NOT THE REST. Both are histories the agencies themselves
 * don't keep in one place: the State Department posts each visa bulletin as
 * its own page, and DOL overwrites its processing-times page every time it
 * updates it, so the readings before today exist only where someone saved
 * them. Everything else on the site is either the agencies' own downloadable
 * files (better fetched from them) or our compilation, which the Terms keep
 * (§4 and §6). These two are the exception the Terms name.
 *
 * Plain module, no server imports: the routes and the page build the files
 * from rows the server read, and the tests build them from fixtures.
 */

import { parseCutoff } from "@/lib/perm";
import { csvCell } from "@/lib/caseSearchCsv";

export const OPEN_DATA_LICENSE = {
  name: "Creative Commons Attribution-NonCommercial 4.0 International",
  short: "CC BY-NC 4.0",
  url: "https://creativecommons.org/licenses/by-nc/4.0/",
} as const;

/** The permission we give beyond the licence, and where to ask for the rest. One sentence each, shown wherever the licence is. */
export const OPEN_DATA_EXTRA = {
  allowed:
    "News reporting, research and teaching may also use them with credit and a link, in a commercial publication too, and anyone may train or tune an AI model on them.",
  ask: "Any other commercial use needs our written permission: email support@permtracker.app.",
} as const;

/** The day the licence changed from CC BY 4.0; a copy taken before it keeps the old licence. */
export const OPEN_DATA_NC_FROM = "2026-11-06";

/** The credit line the licence asks for, ready to paste. */
export const OPEN_DATA_CREDIT = "PERM Tracker (permtracker.app)";

/**
 * The same credit for a web page, with the link a reader can follow back to
 * the files. The licence asks for the source; a link is how a reader finds it.
 */
export function openDataCreditHtml(siteUrl: string): string {
  const base = siteUrl.replace(/\/$/, "");
  return `Source: <a href="${base}/open-data">PERM Tracker</a>, from U.S. Department of State and Department of Labor records. <a href="${OPEN_DATA_LICENSE.url}">${OPEN_DATA_LICENSE.short}</a>.`;
}

/**
 * Figures to quote that aren't files (Batch 8): the agencies' own figures the site loads (USCIS's, the immigration
 * courts', ICE's and CBP's), our sample of USCIS's case pages,
 * and the timelines people report, each a set of totals on its own page, dated by the registry the ingests keep
 * (`getFreshness`, the same dates the pages' source lines print). Aggregates only: no receipt number, name or single
 * case is in any of them. The Terms open only the files with a DOI below for reuse as data, so these are quoted with credit
 * and a link, like every figure on the site, and offered as no download.
 */
export const CITABLE_FIGURES: ReadonlyArray<{ dataset: string; href: string; what: string }> = [
  {
    dataset: "uscis-sample",
    href: "/uscis-receipt-blocks",
    what: "The share of cases with IOE numbers USCIS shows as approved, waiting or asked for more evidence, by receipt month and by block of 100,000 numbers. Service center numbers (EAC, LIN and the rest) have their own shares by block of 10,000 once the sample covers the block. It also gives, for IOE numbers, the receipt month USCIS has reached for each form and the receipts it issues a day. Each share has its 95% margin and the number of cases behind it.",
  },
  {
    dataset: "uscis-posted-times",
    href: "/uscis-processing-times",
    what: "Every time USCIS's processing-times page has posted since March 2022, by form, category and office: the time within which it decided 8 cases in 10.",
  },
  {
    dataset: "uscis-form-quarters",
    href: "/uscis-processing-times",
    what: "Each USCIS form's receipts, approvals, denials, pending count and typical months to a decision (median), quarter by quarter.",
  },
  {
    dataset: "uscis-i485-offices",
    href: "/i485-by-field-office",
    what: "I-485s received, approved, denied and pending at each USCIS field office and service center, each quarter, with employment-based and family-based cases apart.",
  },
  {
    dataset: "uscis-eb-awaiting-visa",
    href: "/i140-awaiting-visa",
    what: "Approved I-140, I-360 and I-526 petitions still waiting for a visa number, by preference and country of birth.",
  },
  {
    dataset: "uscis-i130-offices",
    href: "/uscis-processing-times/i-130#offices",
    what: "I-130s received, approved, denied and pending at each USCIS field office and service center, each quarter, with immediate relatives apart.",
  },
  {
    dataset: "uscis-family-awaiting-visa",
    href: "/visa-bulletin/family#waiting",
    what: "Approved I-130 petitions still waiting for a visa number, by family preference category and country of birth.",
  },
  {
    dataset: "uscis-rfe",
    href: "/uscis-rfe-rates",
    what: "How often USCIS asked for more evidence on the I-129 petitions it decided each month since FY2015, by visa classification.",
  },
  {
    dataset: "uscis-daca-active",
    href: "/daca#holders",
    what: "People with DACA on each quarter's last day, by where they were born and where they live, rounded to the ten.",
  },
  {
    dataset: "uscis-daca-requests",
    href: "/daca#requests",
    what: "DACA requests approved and denied each fiscal year since 2012, first requests and renewals apart.",
  },
  {
    dataset: "uscis-tps",
    href: "/tps#decisions",
    what: "TPS applications received, approved and denied each quarter, and by country.",
  },
  {
    dataset: "uscis-u-visa",
    href: "/uscis-processing-times/i-918#u-decisions",
    what: "U visa petitions received, approved, denied and waiting each fiscal year.",
  },
  {
    dataset: "uscis-t-visa",
    href: "/uscis-processing-times/i-914#t-decisions",
    what: "T visa applications received, approved, denied and waiting each fiscal year.",
  },
  {
    dataset: "uscis-vawa",
    href: "/uscis-processing-times/i-360#vawa-decisions",
    what: "VAWA self-petitions received, approved, denied and waiting each fiscal year.",
  },
  {
    dataset: "uscis-sij",
    href: "/uscis-processing-times/i-360#sij-decisions",
    what: "Special immigrant juvenile petitions received, approved, denied and waiting each fiscal year.",
  },
  {
    dataset: "uscis-sij-timing",
    href: "/uscis-processing-times/i-360#sij-waits",
    what: "How long the juvenile petitions still waiting have waited, and the average days to a decision each month.",
  },
  {
    dataset: "uscis-waivers",
    href: "/uscis-processing-times/i-601#waivers",
    what: "Waiver applications received, approved, denied and waiting each quarter, by form.",
  },
  {
    dataset: "uscis-eb5-receipts",
    href: "/uscis-processing-times/i-526e#eb5",
    what: "EB-5 petitions received each month, and by investment category and country of birth.",
  },
  {
    dataset: "i485-inventory",
    href: "/tools/i485-queue-position",
    what: "Pending employment-based I-485s by priority date and country, as USCIS counts them.",
  },
  {
    dataset: "eoir-courts",
    href: "/immigration-courts",
    what: "Cases waiting at each immigration court, how many it decided, how long a decision took and how they ended, worked out from the Justice Department's monthly EOIR case file. Counts and shares only.",
  },
  {
    dataset: "eoir-appeals",
    href: "/immigration-appeals",
    what: "Appeals the Board of Immigration Appeals decided and has waiting, and how they ended, worked out from EOIR's monthly case file. Counts and shares only.",
  },
  {
    dataset: "ice-detention",
    href: "/ice-detention",
    what: "People ICE holds in detention on an average day, month by month since 2018, the average stay and each facility, from ICE's own workbooks.",
  },
  {
    dataset: "cbp-encounters",
    href: "/border-encounters",
    what: "CBP's encounters at the US borders each month since October 2020, by border, group, country and state, from CBP's own files.",
  },
  {
    dataset: "cbp-airport-waits",
    href: "/airport-wait-times",
    what: "How long passport control took at each US airport over the newest four weeks, non-US passengers and US citizens apart, from CBP's Airport Wait Times.",
  },
  {
    dataset: "reported-cases",
    href: "/green-card-timelines",
    what: "How long each green card step took for the cases people reported themselves, as typical times and counts, each person once. Self-reported and unchecked.",
  },
];

/**
 * The open files as dated snapshots with a DOI (Zenodo, December 14, 2026), each under the licence above. The first two
 * are the files on this page; the other three are the further histories the Terms name. Ids are Zenodo's record numbers.
 */
export const OPEN_DATA_DOIS: ReadonlyArray<{ title: string; doi: string; what: string }> = [
  {
    title: "Visa bulletin cutoffs",
    doi: "10.5281/zenodo.25214492",
    what: "Every cell of every visa bulletin we hold, employment and family, both charts.",
  },
  {
    title: "DOL processing times",
    doi: "10.5281/zenodo.25214477",
    what: "Every reading of DOL's processing-times page for PERM and prevailing wage requests.",
  },
  {
    title: "PERM decisions by month",
    doi: "10.5281/zenodo.25214479",
    what: "How many PERM applications DOL certified, denied and withdrew each month.",
  },
  {
    title: "Wage requests waiting",
    doi: "10.5281/zenodo.25214483",
    what: "The PERM prevailing wage requests still waiting at DOL, by the month DOL received them, reading by reading.",
  },
  {
    title: "USCIS cases decided",
    doi: "10.5281/zenodo.25696884",
    what: "For each USCIS form's cases with IOE numbers, how many from each receipt month are decided, approved or still open, from the USCIS receipts we check.",
  },
];

/** The freshness registry's datasets the two open files are built from: the visa bulletins and DOL's readings. */
export const OPEN_DATA_DATASETS: readonly string[] = ["visa-bulletin", "processing-times"];

/** Where /open-data states the licence (its Credit section). */
export const OPEN_DATA_LICENCE_HREF = "/open-data#credit";

export const OPEN_DATA_PATHS = {
  bulletinCsv: "/open-data/visa-bulletins.csv",
  bulletinJson: "/open-data/visa-bulletins.json",
  dolCsv: "/open-data/dol-processing-times.csv",
  dolJson: "/open-data/dol-processing-times.json",
} as const;

type Chart = Record<string, Partial<Record<string, string>>> | null;

/** One stored bulletin, as `visa_bulletins` holds it. Cells are as printed. */
export interface BulletinRecord {
  bulletinMonth: string;
  sourceUrl: string | null;
  finalAction: Chart;
  datesForFiling: Chart;
  familyFinalAction: Chart;
  familyDatesForFiling: Chart;
}

export interface BulletinRow {
  bulletin_month: string;
  preference: "employment" | "family";
  chart: "final_action" | "dates_for_filing";
  category: string;
  country: string;
  as_printed: string;
  cutoff_date: string;
  status: "date" | "current" | "unavailable" | "unread";
}

const BULLETIN_COLUMNS = [
  "bulletin_month",
  "preference",
  "chart",
  "category",
  "country",
  "as_printed",
  "cutoff_date",
  "status",
] as const;

/** One row per printed cell, oldest bulletin first, charts in a fixed order. */
export function bulletinRows(bulletins: readonly BulletinRecord[]): BulletinRow[] {
  const out: BulletinRow[] = [];
  const sorted = [...bulletins].sort((a, b) => a.bulletinMonth.localeCompare(b.bulletinMonth));
  for (const b of sorted) {
    const charts: Array<[BulletinRow["preference"], BulletinRow["chart"], Chart]> = [
      ["employment", "final_action", b.finalAction],
      ["employment", "dates_for_filing", b.datesForFiling],
      ["family", "final_action", b.familyFinalAction],
      ["family", "dates_for_filing", b.familyDatesForFiling],
    ];
    for (const [preference, chart, cells] of charts) {
      if (!cells) continue;
      for (const [category, byCountry] of Object.entries(cells)) {
        for (const [country, printed] of Object.entries(byCountry ?? {})) {
          if (!printed) continue;
          const cut = parseCutoff(printed);
          out.push({
            bulletin_month: b.bulletinMonth,
            preference,
            chart,
            category,
            country,
            as_printed: printed,
            cutoff_date: cut?.kind === "date" ? cut.iso : "",
            // "unread" is a cell the parser could not read as a date, C or U.
            // It stays in the file, as printed, rather than vanishing.
            status: cut ? (cut.kind === "date" ? "date" : cut.kind) : "unread",
          });
        }
      }
    }
  }
  return out;
}

/** The DOL snapshot fields this file carries (the stored shape, minus nothing). */
export interface DolReading {
  permAsOf: string;
  permQueues: Array<{ queue: string; priorityDate: string | null; raw: string }>;
  permAverageDays: Array<{ determination: string; month: string | null; period?: string; calendarDays: number | null; raw: string }>;
  pwdAsOf: string | null;
  pwdQueues: Array<{ program: string; oewsReceiptDate: string | null; nonOewsReceiptDate: string | null }>;
  pwdPermBacklog: Array<{ receiptMonth: string; remainingRequests: number }>;
  sourceUrl: string;
  fetchedAt: number;
  /** The Internet Archive's copy of DOL's page a reading came from, before Aug 20 2026 (src/lib/dolArchive.ts). */
  archivedFrom?: string;
}

export interface DolRow {
  as_of: string;
  table: "perm_queue" | "perm_average_days" | "pwd_queue_oews" | "pwd_queue_non_oews" | "pwd_perm_backlog";
  row: string;
  month: string;
  calendar_days: number | "";
  remaining_requests: number | "";
  /**
   * The window an average covers, as DOL prints it ("Last 30 Days"). From Oct 31 2026 DOL averages over windows
   * instead of by month, so those rows have a blank month and this filled. Last, so files read before it existed
   * keep their columns.
   */
  period: string;
  /** The Internet Archive's copy of DOL's page the row came from; blank for our own readings. Last, like period. */
  source: string;
}

const DOL_COLUMNS = ["as_of", "table", "row", "month", "calendar_days", "remaining_requests", "period", "source"] as const;

/**
 * One row per published value, oldest date first. A blank month means DOL
 * printed "--" that day; the cell is kept so the row's absence isn't mistaken
 * for a gap in our record.
 *
 * Each half is written once per DOL date. A reading carries both halves, and
 * two readings can share a PERM date (DOL moved only its wage figures, Sep 30
 * 2026) or a wage date (only the PERM figures moved), which used to repeat
 * the shared half. Where two readings disagree about one date, the one we
 * recorded later wins.
 */
export function dolRows(readings: readonly DolReading[]): DolRow[] {
  const time = (r: DolReading) => (Number.isFinite(r.fetchedAt) ? r.fetchedAt : 0);
  const byTime = [...readings].sort((a, b) => time(a) - time(b));
  const perm = new Map<string, DolReading>();
  const pwd = new Map<string, DolReading>();
  for (const r of byTime) {
    perm.set(r.permAsOf, r);
    if (r.pwdAsOf) pwd.set(r.pwdAsOf, r);
  }
  const blocks: Array<{ asOf: string; order: number; rows: DolRow[] }> = [];
  for (const [asOf, r] of perm) {
    const rows: DolRow[] = [];
    for (const q of r.permQueues) {
      rows.push({ as_of: asOf, table: "perm_queue", row: q.queue, month: q.priorityDate ?? "", calendar_days: "", remaining_requests: "", period: "", source: r.archivedFrom ?? "" });
    }
    for (const d of r.permAverageDays) {
      rows.push({
        as_of: asOf,
        table: "perm_average_days",
        row: d.determination,
        month: d.month ?? "",
        calendar_days: d.calendarDays ?? "",
        remaining_requests: "",
        period: d.period ?? "",
        source: r.archivedFrom ?? "",
      });
    }
    blocks.push({ asOf, order: 0, rows });
  }
  for (const [asOf, r] of pwd) {
    const rows: DolRow[] = [];
    for (const p of r.pwdQueues) {
      rows.push({ as_of: asOf, table: "pwd_queue_oews", row: p.program, month: p.oewsReceiptDate ?? "", calendar_days: "", remaining_requests: "", period: "", source: r.archivedFrom ?? "" });
      rows.push({ as_of: asOf, table: "pwd_queue_non_oews", row: p.program, month: p.nonOewsReceiptDate ?? "", calendar_days: "", remaining_requests: "", period: "", source: r.archivedFrom ?? "" });
    }
    for (const b of r.pwdPermBacklog) {
      rows.push({ as_of: asOf, table: "pwd_perm_backlog", row: "PERM", month: b.receiptMonth, calendar_days: "", remaining_requests: b.remainingRequests, period: "", source: r.archivedFrom ?? "" });
    }
    blocks.push({ asOf, order: 1, rows });
  }
  blocks.sort((a, b) => a.asOf.localeCompare(b.asOf) || a.order - b.order);
  return blocks.flatMap((b) => b.rows);
}

function toCsv<T extends object>(columns: readonly (keyof T & string)[], rows: readonly T[]): string {
  const lines = [columns.join(",")];
  for (const r of rows) lines.push(columns.map((c) => csvCell(r[c])).join(","));
  return `${lines.join("\r\n")}\r\n`;
}

export function bulletinCsv(bulletins: readonly BulletinRecord[]): string {
  return toCsv<BulletinRow>(BULLETIN_COLUMNS, bulletinRows(bulletins));
}

export function dolCsv(readings: readonly DolReading[]): string {
  return toCsv<DolRow>(DOL_COLUMNS, dolRows(readings));
}

const LICENSE_BLOCK = {
  license: OPEN_DATA_LICENSE.url,
  credit: OPEN_DATA_CREDIT,
  homepage: "https://permtracker.app/open-data",
};

export function bulletinJson(bulletins: readonly BulletinRecord[]): string {
  const sorted = [...bulletins].sort((a, b) => a.bulletinMonth.localeCompare(b.bulletinMonth));
  return JSON.stringify({
    name: "Visa bulletin cutoff history",
    ...LICENSE_BLOCK,
    source: "U.S. Department of State, Visa Bulletin",
    cells: "As printed: a date like 15JAN13, C (current: open to every priority date) or U (unavailable: shut to all).",
    bulletins: sorted.map((b) => ({
      bulletinMonth: b.bulletinMonth,
      sourceUrl: b.sourceUrl,
      employment: { finalAction: b.finalAction, datesForFiling: b.datesForFiling },
      family: { finalAction: b.familyFinalAction, datesForFiling: b.familyDatesForFiling },
    })),
  });
}

export function dolJson(readings: readonly DolReading[]): string {
  const sorted = [...readings].sort(
    (a, b) => a.permAsOf.localeCompare(b.permAsOf) || (a.pwdAsOf ?? "").localeCompare(b.pwdAsOf ?? ""),
  );
  return JSON.stringify({
    name: "DOL processing times history",
    ...LICENSE_BLOCK,
    source: "U.S. Department of Labor, FLAG processing times (flag.dol.gov/processingtimes)",
    months: "YYYY-MM. Null where DOL printed --, and on averages DOL gives over a window (period) from Oct 31 2026.",
    readings: sorted.map(({ fetchedAt, ...r }) => ({ ...r, recordedAt: isoOrNull(fetchedAt) })),
  });
}

/** When our ingest stored the reading; a stored value that isn't a time gives null, not a throw. */
function isoOrNull(ms: unknown): string | null {
  const n = Number(ms);
  return Number.isFinite(n) && n > 0 ? new Date(n).toISOString() : null;
}

/** Response headers for a download: its type, its name, its licence, and open to any site. */
export function downloadHeaders(kind: "csv" | "json", filename: string): HeadersInit {
  return {
    "Content-Type": kind === "csv" ? "text/csv; charset=utf-8" : "application/json; charset=utf-8",
    "Content-Disposition": `${kind === "csv" ? "attachment" : "inline"}; filename="${filename}"`,
    "Access-Control-Allow-Origin": "*",
    Link: `<${OPEN_DATA_LICENSE.url}>; rel="license"`,
  };
}
