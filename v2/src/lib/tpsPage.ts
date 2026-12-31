/**
 * The TPS page's rows (/tps): where each country's designation stands on a given day, from the one record the TPS road
 * reads (convex/lib/tpsDesignations.ts) and its re-registration rule (convex/lib/tps.ts reregistrationWindow). Pure, so
 * the page and its test read the same answer.
 */

import { DESIGNATIONS } from "@convex/lib/tpsDesignations";
import type { PolicyNotice } from "@/lib/db/policyNotices";
import { toCsv } from "@/lib/lists/csv";
import { longDate } from "@convex/lib/months";
import { countriesNamedIn, extensionLines, reregistrationWindow, workPermitLine, type ReregistrationWindow, type TpsDesignation } from "@convex/lib/tps";

/**
 * In force (a designation whose period runs, or USCIS says goes on), in force until a termination's day still ahead,
 * ended on a day that has passed, or terminated with no one day the sources agree on.
 */
export type TpsRowState = "in-force" | "ending" | "ended" | "ended-undated";

export interface TpsRow {
  d: TpsDesignation;
  state: TpsRowState;
  /** The last day of TPS the sources give: the period's end, or the termination's day; null where none is known. */
  until: string | null;
  /** The re-registration window in the newest notice, where it stands today; null with none. */
  window: ReregistrationWindow | null;
}

/** Where one designation stands on `today` (an Eastern day). A termination's own day still counts as in force. */
export function tpsRow(d: TpsDesignation, today: string): TpsRow {
  if (d.status === "designated") {
    return { d, state: "in-force", until: d.continues ? null : (d.period?.to ?? null), window: reregistrationWindow(d.country, today) };
  }
  if (!d.endsOn) return { d, state: "ended-undated", until: null, window: null };
  return { d, state: d.endsOn >= today ? "ending" : "ended", until: d.endsOn, window: null };
}

/** Every country on `today`: those with TPS now by name, then those it has ended for, the latest end first. */
export function tpsRows(today: string): { now: TpsRow[]; ended: TpsRow[] } {
  const rows = DESIGNATIONS.map((d) => tpsRow(d, today));
  const now = rows.filter((r) => r.state === "in-force" || r.state === "ending").sort((a, b) => a.d.name.localeCompare(b.d.name));
  const ended = rows
    .filter((r) => r.state === "ended" || r.state === "ended-undated")
    .sort((a, b) => (b.until ?? "").localeCompare(a.until ?? "") || a.d.name.localeCompare(b.d.name));
  return { now, ended };
}

const day = (iso: string) => longDate(iso) ?? iso;

/** A country by name with the last day of its TPS, where the sources give one: "until" for a termination, "through" for a period. */
export const nameUntil = (r: TpsRow): string => (r.until ? `${r.d.name} (${r.state === "ending" ? "until" : "through"} ${day(r.until)})` : r.d.name);

/** What a country's row says about how long its TPS lasts, on `today`. */
export function untilLine(r: TpsRow, today: string): string {
  const { d } = r;
  const extension = extensionLines(d, today, day);
  if (extension) return extension.join(" ");
  if (r.state === "ended") return `TPS for ${d.name} ended ${day(r.until!)}.`;
  if (r.state === "ended-undated") return `DHS terminated TPS for ${d.name}.`;
  if (r.state === "ending") return `DHS terminated it. TPS for ${d.name} ends ${day(r.until!)}.`;
  if (d.continues && d.period) {
    return `The last notice's period ran to ${day(d.period.to)}. USCIS says people with TPS keep it, with work authorization, until DHS announces more.`;
  }
  return d.period ? `Designated through ${day(d.period.to)}.` : `Designated for TPS.`;
}

const TPS_SAID = /\btps\b|temporary protected status/i;

/**
 * Where TPS stands for the countries a question names, in sentences, or for every country when it names none; null for a
 * question that isn't about TPS. A Haitian holder was told they can work, months after TPS for Haiti ended.
 */
export function tpsNow(question: string, today: string): string[] | null {
  if (!TPS_SAID.test(question)) return null;
  const { now, ended } = tpsRows(today);
  const named = new Set(countriesNamedIn(question));
  const asked = [...now, ...ended].filter((r) => named.has(r.d.country));
  if (asked.length === 0) {
    return [
      `Countries with TPS now: ${now.map(nameUntil).join(", ")}.`,
      ...now.filter((r) => r.state === "ending").map((r) => `${untilLine(r, today)} ${workPermitLine(r.d, today, day)}`),
      `TPS has ended for ${ended.map((r) => r.d.name).join(", ")}. A country on neither list has none.`,
    ];
  }
  return asked.flatMap((r) => [
    r.state === "in-force" ? `${r.d.name}: ${untilLine(r, today)}` : untilLine(r, today),
    ...(now.includes(r) ? [workPermitLine(r.d, today, day)] : ["TPS from that country alone no longer lets a person work. Another status, or another kind of work permit, still does."]),
    r.d.uscis ? `USCIS's page says: ${r.d.uscis.words}` : null,
  ]).filter((line) => line !== null);
}

/** Every country in the record as a spreadsheet: each date copied from it, none worked out, beside its Federal Register notice. */
export function tpsCsv(): string {
  return toCsv<TpsDesignation>(
    {
      filename: "tps-countries.csv",
      header: ["Country", "Status", "Designation from", "Designation to", "Re-registration opens", "Re-registration closes", "Termination effective", "Day the notice set, where later moved", "Federal Register citation", "Notice published", "Notice link"],
      row: (d) => [
        d.name,
        d.continues ? "designated, continuing until DHS announces more" : d.status,
        d.period?.from ?? null,
        d.period?.to ?? null,
        d.reregistration?.opens ?? null,
        d.reregistration?.closes ?? null,
        d.endsOn,
        d.noticeEndsOn ?? null,
        d.notice.citation,
        d.notice.published,
        d.notice.url,
      ],
    },
    [...DESIGNATIONS].sort((a, b) => a.name.localeCompare(b.name)),
  );
}

/** The countries whose re-registration window is open on `today`, or opens later, with their days. */
export function openWindows(rows: readonly TpsRow[]): TpsRow[] {
  return rows.filter((r) => r.window && r.window.state !== "closed");
}

/** One court order and every country it bears on; `words` is null where the countries' sources word it differently. */
export interface CourtOrderGroup {
  day: string;
  court: string;
  cites: string;
  words: string | null;
  countries: { name: string; url: string }[];
}

/** Every court order in the record, one entry per order across the countries it bears on, the newest first. */
export function courtOrderGroups(): CourtOrderGroup[] {
  const groups = new Map<string, CourtOrderGroup>();
  for (const d of DESIGNATIONS) {
    for (const o of d.courts ?? []) {
      const key = `${o.day}|${o.court}|${o.cites}`;
      const g = groups.get(key);
      if (!g) groups.set(key, { day: o.day, court: o.court, cites: o.cites, words: o.words, countries: [{ name: d.name, url: o.url }] });
      else {
        if (g.words !== o.words) g.words = null;
        g.countries.push({ name: d.name, url: o.url });
      }
    }
  }
  return [...groups.values()].sort((a, b) => b.day.localeCompare(a.day) || a.court.localeCompare(b.court));
}

/**
 * By country, the newest Federal Register document about its TPS that's later than the notice the record was read from:
 * until someone reads it into the record, the page can't call that country's dates current. A document filed for public
 * inspection counts, since it's printed within days; one withdrawn doesn't.
 */
export function newerNotices(notices: readonly PolicyNotice[]): Map<string, PolicyNotice> {
  const out = new Map<string, PolicyNotice>();
  for (const n of notices) {
    if (n.source !== "federal-register" && n.source !== "public-inspection") continue;
    if (n.status === "withdrawn" || !/temporary protected status/i.test(n.title)) continue;
    for (const code of countriesNamedIn(n.title)) {
      const held = DESIGNATIONS.find((d) => d.country === code)!.notice;
      if (n.publicationDate <= held.published || held.url.includes(`/${n.documentNumber}/`)) continue;
      const other = out.get(code);
      if (!other || n.publicationDate > other.publicationDate) out.set(code, n);
    }
  }
  return out;
}

/** How many notices the page lists. */
const NEWS_ROWS = 6;

/** The newest documents about TPS in the policy feed: named so in their title, the latest first. */
export function tpsNews(notices: readonly PolicyNotice[]): PolicyNotice[] {
  return notices
    .filter((n) => /temporary protected status|\bTPS\b/i.test(n.title))
    .sort((a, b) => b.publicationDate.localeCompare(a.publicationDate))
    .slice(0, NEWS_ROWS);
}
