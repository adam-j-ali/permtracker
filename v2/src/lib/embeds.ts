/**
 * Every tool and chart another site can put on its own page, in one list.
 *
 * AN EMBED IS THE TOOL ITSELF, NOT A COPY OF IT. Each `/embed/<slug>` route
 * renders the tool's own page component and shows only the section marked
 * `data-embed="<slug>"` (see `EmbedFrame`), so an embed can never drift from
 * the page it came from: same data, same code, same day's figures. A page
 * section may belong to more than one embed (the attribute takes a
 * space-separated list), which is how the bulletin board is both part of the
 * priority-date page and an embed of its own.
 *
 * Framing is allowed on `/embed/*` ONLY (next.config.ts); every other page
 * keeps `frame-ancestors 'none'`. Embed pages are noindex and point their
 * canonical at the full tool, so a pasted embed never competes with the page
 * it came from.
 */

import { SITE_URL } from "@/lib/constants/site";

export type EmbedGroup = "lookup" | "estimate" | "calculator" | "chart";

export interface EmbedDef {
  slug: string;
  /** What the embed's own title bar says. */
  title: string;
  /** One line for the gallery. */
  blurb: string;
  /** The full tool on this site; the embed's footer links here. */
  href: string;
  /** A starting iframe height in CSS pixels, from the tool's usual first view. */
  height: number;
  /**
   * The taller frame a narrow page needs, so the box opens whole on a phone and in an article's column. The frame is
   * `height` tall, or `at0` minus `perVw` hundredths of the page's width when that's taller (`embedFrameHeight`).
   * Both numbers come from measuring the box's first view at each frame width; `embeds.test.tsx` holds the tables.
   * Unset, the frame keeps `height` at every width: right for a tool whose first view already fits, and for a long
   * one (a filled-in example, a page of charts), whose frame is a window that scrolls.
   */
  narrow?: { at0: number; perVw: number };
  group: EmbedGroup;
}

export const EMBEDS: readonly EmbedDef[] = [
  { slug: "case-status", title: "Check a DOL case", blurb: "Look up any PERM, prevailing wage, LCA, H-2A, H-2B or CW-1 case number and see DOL's current status.", href: "/perm-case-status", height: 560, narrow: { at0: 900, perVw: 51 }, group: "lookup" },
  { slug: "uscis-receipt", title: "Check a USCIS receipt", blurb: "A box for a USCIS receipt number that opens the last status we saw for it, and the day, in a new tab.", href: "/uscis-case-status", height: 360, narrow: { at0: 640, perVw: 50 }, group: "lookup" },
  { slug: "perm-timeline", title: "When will DOL decide my PERM?", blurb: "An estimate from the day DOL received the case, counted against DOL's own queue.", href: "/tools/perm-timeline-calculator", height: 1020, narrow: { at0: 1560, perVw: 75 }, group: "estimate" },
  { slug: "pwd-queue", title: "Prevailing wage wait", blurb: "Where a prevailing wage request sits in DOL's queue, and when it's likely to be reached.", href: "/tools/pwd-calculator", height: 760, group: "estimate" },
  { slug: "i140-queue", title: "I-140 wait", blurb: "USCIS's own I-140 processing figures for each category, and what they mean for a filing.", href: "/uscis-processing-times/i-140#queue", height: 760, group: "estimate" },
  { slug: "i485-position", title: "Place in the I-485 line", blurb: "How many pending I-485s sit ahead of a priority date, from USCIS's inventory.", href: "/tools/i485-queue-position#i485-ahead", height: 860, group: "estimate" },
  { slug: "priority-date", title: "Is my priority date current?", blurb: "A priority date against every visa bulletin since October 2014.", href: "/tools/i485-queue-position#bulletin", height: 820, group: "estimate" },
  { slug: "green-card-timeline", title: "The whole green card timeline", blurb: "PWD, PERM, I-140 and the priority date, stage by stage, from each agency's own figures.", href: "/tools/green-card-timeline", height: 980, group: "estimate" },
  { slug: "perm-deadlines", title: "PERM deadlines", blurb: "The recruitment window, the filing window and the PWD cap, computed by the rules.", href: "/tools/perm-deadline-calculator", height: 820, group: "calculator" },
  { slug: "rfi-deadline", title: "RFI response deadline", blurb: "The date a PERM RFI response is due.", href: "/tools/rfi-deadline", height: 560, narrow: { at0: 650, perVw: 19 }, group: "calculator" },
  { slug: "pwd-validity", title: "When a prevailing wage expires", blurb: "The validity window of a determination, by the OEWS wage-year rule.", href: "/tools/pwd-validity", height: 600, group: "calculator" },
  { slug: "pd-retention", title: "Keeping a priority date", blurb: "Whether an earlier priority date carries over to a new I-140.", href: "/tools/job-change-check#exact-days", height: 640, narrow: { at0: 790, perVw: 21 }, group: "calculator" },
  { slug: "h1b-lottery", title: "H-1B lottery odds for a job", blurb: "The OEWS level an offer meets, from DOL, and DHS's estimated chance at that level in the weighted draw.", href: "/tools/h1b-lottery-odds-calculator", height: 920, narrow: { at0: 1830, perVw: 113 }, group: "calculator" },
  { slug: "h1b-six-year", title: "H-1B six-year limit", blurb: "When the six years run out, and the extensions a pending green card can earn.", href: "/tools/h1b-six-year-limit", height: 700, narrow: { at0: 920, perVw: 29 }, group: "calculator" },
  { slug: "green-card-fees", title: "Green card fees", blurb: "Every government filing fee from PERM to the green card, by who pays.", href: "/tools/green-card-fees", height: 820, group: "calculator" },
  { slug: "wage-levels", title: "Prevailing wage levels", blurb: "The four OEWS wage levels for an occupation and an area, live from DOL.", href: "/tools/wage-levels", height: 900, narrow: { at0: 1280, perVw: 40 }, group: "calculator" },
  { slug: "salary-explorer", title: "PERM salaries", blurb: "Offered wages on certified PERM cases, by occupation, state and year.", href: "/perm-wages#explore", height: 900, group: "calculator" },
  { slug: "compare-offer", title: "Compare my offer", blurb: "A salary offer against H-1B LCA wages for the same job and state.", href: "/tools/compare-my-offer", height: 920, narrow: { at0: 1260, perVw: 33 }, group: "calculator" },
  { slug: "i140-trends", title: "I-140 trends", blurb: "USCIS I-140 receipts, approvals and pending by quarter.", href: "/tools/i140-trends", height: 760, group: "chart" },
  { slug: "perm-queue", title: "The PERM queue by filing month", blurb: "Every filing month's undecided cases, and the month DOL is working by our check.", href: "/perm-queue", height: 1050, narrow: { at0: 1650, perVw: 110 }, group: "chart" },
  { slug: "perm-processing-times", title: "PERM processing times today", blurb: "The filing month DOL is deciding, by our check of DOL's case status, with DOL's own average days and the prevailing wage line. It keeps itself current.", href: "/perm-queue#wait", height: 860, narrow: { at0: 1790, perVw: 161 }, group: "chart" },
  { slug: "uscis-receipt-blocks", title: "Approvals by USCIS receipt block", blurb: "The share of sampled cases USCIS shows as approved in each block of 100,000 IOE receipt numbers, with its margin.", href: "/uscis-receipt-blocks", height: 760, group: "chart" },
  { slug: "i485-by-field-office", title: "I-485s at each USCIS office", blurb: "USCIS's own quarterly I-485 counts for every field office and service center, searchable.", href: "/i485-by-field-office", height: 900, group: "chart" },
  { slug: "consular-posts", title: "Consulate interview lines", blurb: "The month each consulate is scheduling immigrant visa interviews for, and the visas it issued, from the State Department.", href: "/consular-posts", height: 900, group: "chart" },
  { slug: "reported-timelines", title: "How long each green card step took", blurb: "The typical days for each step, from people who reported their own cases, each person counted once.", href: "/green-card-timelines", height: 1000, group: "chart" },
  { slug: "estimate-checks", title: "How close the estimates land", blurb: "Each kind of date PERM Tracker gives, checked against what DOL and the State Department then did.", href: "/estimate-scorecard", height: 760, group: "chart" },
  { slug: "visa-bulletin", title: "Visa bulletin cutoffs", blurb: "Final action and filing dates by category and country, with the month's movement.", href: "/visa-bulletin", height: 820, group: "chart" },
  { slug: "nvc-times", title: "NVC processing times", blurb: "The day the National Visa Center has reached on new cases, documents and questions, from the State Department's weekly page.", href: "/nvc-processing-times", height: 690, narrow: { at0: 1440, perVw: 72 }, group: "chart" },
  { slug: "i751-window", title: "When to file Form I-751", blurb: "The 90-day window to remove the conditions on a two-year green card.", href: "/tools/i751-filing-window", height: 600, narrow: { at0: 700, perVw: 11 }, group: "calculator" },
  { slug: "n400-early-filing", title: "When you can file the N-400", blurb: "The earliest day to file for citizenship, 90 days ahead of the residence requirement.", href: "/tools/n400-early-filing", height: 710, narrow: { at0: 810, perVw: 14 }, group: "calculator" },
  { slug: "cspa-age", title: "Will your child age out?", blurb: "The CSPA age from the petition, the visa bulletin and the birth date.", href: "/tools/cspa-age-calculator", height: 1020, narrow: { at0: 1790, perVw: 100 }, group: "calculator" },
  { slug: "cap-gap", title: "How long the cap-gap lasts", blurb: "When F-1 status and work carry on while an H-1B petition is pending.", href: "/tools/cap-gap-calculator", height: 660, narrow: { at0: 1030, perVw: 37 }, group: "calculator" },
  { slug: "uscis-rfe-deadline", title: "USCIS evidence request deadline", blurb: "The day a response to a USCIS request for evidence is due.", href: "/tools/rfe-response-deadline", height: 680, narrow: { at0: 1080, perVw: 37 }, group: "calculator" },
];

export const EMBED_GROUP_LABEL: Record<EmbedGroup, string> = {
  lookup: "Look up a case",
  estimate: "Estimates",
  calculator: "Calculators",
  chart: "Charts",
};

export function embedBySlug(slug: string): EmbedDef | null {
  return EMBEDS.find((e) => e.slug === slug) ?? null;
}

/**
 * What a site pastes: the iframe (lazy, borderless, titled, sized to start)
 * and one source line under it.
 *
 * The source line is the only part that links from the embedding site's own
 * page. The frame's footer links to the full tool too, but that link lives on
 * our domain inside the frame, so without the line an embedding site credits
 * nothing where search engines read it. A site can delete the line; it is
 * offered, not enforced.
 */
export function embedSnippet(def: EmbedDef, origin = SITE_URL): string {
  const title = def.title.replace(/"/g, "&quot;");
  // The height attribute is the frame's height wherever the style's rule isn't understood.
  const tall = def.narrow ? `;height:max(${def.height}px,calc(${def.narrow.at0}px - ${def.narrow.perVw}vw))` : "";
  const frame = `<iframe src="${origin}/embed/${def.slug}" title="${title}" width="100%" height="${def.height}" style="border:0;max-width:100%${tall}" loading="lazy"></iframe>`;
  const source = `<p style="margin:4px 0 0;font-size:13px">Source: <a href="${origin}${def.href}">PERM Tracker</a></p>`;
  return `${frame}\n${source}`;
}

/** The height, in CSS pixels, the pasted frame takes on a page `pageWidth` pixels wide: the rule `embedSnippet` writes. */
export function embedFrameHeight(def: EmbedDef, pageWidth: number): number {
  if (!def.narrow) return def.height;
  return Math.max(def.height, def.narrow.at0 - (def.narrow.perVw / 100) * pageWidth);
}

/**
 * The embedding site's key for the per-site lookup cap: a lowercased
 * hostname, "www." dropped, or "unknown". Anything that isn't a plain
 * hostname collapses to "unknown", so a crafted value cannot mint a fresh
 * budget bucket per request.
 */
export function siteKeyOf(raw: string | null | undefined): string {
  if (!raw) return "unknown";
  let host = raw.trim().toLowerCase();
  if (host.length > 300) return "unknown";
  try {
    if (/^https?:\/\//.test(host)) host = new URL(host).hostname;
  } catch {
    return "unknown";
  }
  host = host.replace(/^www\./, "");
  // Length first, then a flat character class (no nested quantifier), then
  // the two shapes that class lets through: an empty label and a trailing dot.
  if (host.length > 100 || !/^[a-z0-9-]+\.[a-z0-9.-]+$/.test(host)) return "unknown";
  if (host.includes("..") || host.endsWith(".")) return "unknown";
  return host;
}

/**
 * Which site an embedded lookup is running on.
 *
 * The first load of the frame carries the embedding page as its Referer (the
 * default referrer policy sends the origin), so that wins. A lookup submitted
 * from inside the frame is a request from our own page, whose Referer is us;
 * that request carries the site forward in the `site` field the first load
 * wrote into the form. A caller can put anything in that field, which is why
 * EMBED_ALL_DAILY_LIVE exists: the per-site cap shares the budget fairly among
 * honest sites, and the all-sites cap is the guarantee.
 */
export function embedSiteFor(referer: string | null | undefined, carried: string | null | undefined): string {
  let host: string | null = null;
  try {
    host = referer ? new URL(referer).hostname.toLowerCase() : null;
  } catch {
    host = null;
  }
  const ours =
    !host ||
    host === "permtracker.app" ||
    host.endsWith(".permtracker.app") ||
    host === "localhost" ||
    host === "127.0.0.1";
  return ours ? siteKeyOf(carried) : siteKeyOf(referer);
}

/**
 * Live DOL asks one embedding site may trigger per UTC day. Past it, an
 * embedded lookup still answers, from the stored record only. This site's own
 * pages are not counted here; the global daily discovery budget still binds
 * every lookup, embedded or not.
 */
export const EMBED_SITE_DAILY_LIVE = 500;

/**
 * Live DOL asks every embedding site together may trigger per UTC day. The
 * site key comes from the request, so a caller can mint new ones; this cap on
 * the shared resource is the one that cannot be rotated around, and it keeps
 * embeds to a fifth of the site-wide discovery budget (100,000 a day).
 */
export const EMBED_ALL_DAILY_LIVE = 20_000;
