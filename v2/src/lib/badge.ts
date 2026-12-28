import { longDate, MONTH_ABBR, monthYear } from "@convex/lib/months";
import { ISO_MONTH_RE } from "@convex/lib/months";
import { WAIT_FORMS, type FormWait, type MedianKey } from "@/lib/badgeFigures";
import type { FormPage } from "@/lib/uscisForms";
import { NVC_TIMES_PATH, type NvcStepKey } from "@/lib/nvcTimes";
import { monthsPhrase } from "@/lib/uscisQuarterlyShape";
/**
 * The badges: one small image per figure, rendered from data this site already
 * holds and regenerated once a day.
 *
 * A badge is a claim on somebody else's page. There is no room next to it for
 * a caveat and no way to add one later, so the rule is absolute: every badge
 * carries a number that a FEDERAL SOURCE published, or a count of records this
 * site holds, and the date it was true for. None of them carries an estimate,
 * a forecast, or a rate this site derived. The estimator keeps its own record
 * on /estimate-scorecard, where the margin of error can sit beside it.
 *
 * THE FIRST THREE IDS ARE FROZEN. `perm-queue`, `perm-days` and `pwd-queue`
 * are already pasted into READMEs and forum signatures as
 * `permtracker.app/badge/<id>.svg`; renaming one breaks an image on a page
 * this project does not control. New kinds get new ids and nothing is ever
 * re-pointed. `badge.test.ts` says so.
 */

export type BadgeGroup =
  | "DOL queues"
  | "The record"
  | "Where cases sit"
  | "Visa bulletin"
  | "Dates for filing"
  | "USCIS"
  | "State Department"
  | "Immigration courts";

/** The shapes a badge can be drawn in. Not every figure supports every one. */
export const BADGE_STYLES = ["shield", "card", "bar"] as const;
export type BadgeStyle = (typeof BADGE_STYLES)[number];

export const BADGE_THEMES = ["dark", "light"] as const;
export type BadgeTheme = (typeof BADGE_THEMES)[number];

/** "2025-11" -> "Nov 2025"; anything else -> null. */
export function shortMonth(ym: string | null | undefined): string | null {
  if (!ym || !ISO_MONTH_RE.test(ym)) return null;
  const m = Number(ym.slice(5, 7));
  const name = MONTH_ABBR[m - 1];
  return name ? `${name} ${ym.slice(0, 4)}` : null;
}

/** 373939 -> "373,939". Badges are read at a glance, so no scientific shorthand. */
export function groupDigits(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

/**
 * Everything the badges can be built from, assembled once per request.
 *
 * Deliberately a plain object of already-resolved values rather than a handle
 * to the read layer: the renderers and the catalogue page are pure functions
 * of it, so a badge cannot quietly issue its own query.
 */
export interface BadgeData {
  /** DOL processing times. */
  permQueueMonths: Partial<Record<"analyst" | "audit" | "recon", string | null>>;
  /**
   * Where DOL is in the PERM line by our daily read of DOL's own case index (lib/permLine.ts). The PERM queue
   * badge shows it once DOL's page stopped printing a month (Oct 31 2026), with that source named.
   */
  permLine?: { month: string; asOf: string } | null;
  analystReviewDays: number | null;
  pwdMonths: Partial<Record<"perm-oews" | "perm-survey" | "h1b" | "h2b" | "cw1", string | null>>;
  /** DOL's as-of date for the PERM processing-times table, ISO. */
  dolAsOf: string | null;
  /** DOL's own date on its wage-request table, ISO: a separate table, dated on its own (Sep 30 while PERM's read Oct 21). */
  pwdAsOf: string | null;

  /** Counts of the record this site holds, keyed by badge id. */
  counts: Partial<Record<string, { value: number; asOf: string | null }>>;

  /**
   * Counts USCIS or the State Department printed, keyed by badge id, each with the day or month it's for. Absent
   * before the figure reads joined the badges (API 1.2); a missing one renders "no figure today".
   */
  published?: Partial<Record<string, { value: number; asOf: string | null }>>;

  /** USCIS's median months by form, the day each NVC step has reached, and the posted DACA renewal time. */
  medians?: Partial<Record<MedianKey, { months: number; asOf: string }>>;
  nvc?: Partial<Record<NvcStepKey, { through: string; asOf: string }>>;
  daca?: { months: number; asOf: string } | null;
  /** How long each other USCIS form takes, by its page's slug (lib/badgeFigures formWaits). */
  formWaits?: Partial<Record<string, FormWait>>;

  /** The first and last fiscal year of the DOL files the PERM decision count comes from. */
  permYears?: { first: number; last: number } | null;

  /** Dates-for-filing cutoffs, keyed like `bulletin`. */
  filing?: BadgeData["bulletin"];

  /**
   * Pending cases by DOL review stage, each with the date it was last seen.
   *
   * The stamp is PER STAGE, not one date for the table. A figure and its date
   * are one claim, and this site has already shipped the bug where a hub and a
   * leaf printed the same count under two different dates.
   */
  stages: Partial<Record<string, { cases: number; seenTo: string | null }>>;
  /** Everything pending, the denominator the bar style draws against. */
  stagesTotal: number | null;

  /** Visa bulletin final-action cutoffs, keyed `<category>:<country>`. */
  bulletin: Partial<Record<string, { cutoff: string; month: string; series: number[] }>>;
}

export interface BadgeFigure {
  /** The headline, already formatted for display. */
  value: string;
  /** 0..1, for the bar style. */
  fraction?: number;
  /** A normalised 0..1 series, for the card's sparkline. */
  series?: number[];
  /** What the figure is true for, shown in the card footer. */
  asOf: string | null;
  /** Who published it. Badges say this out loud. */
  source: string;
  /** The catalogue's words for it, where they depend on the data. */
  meaning?: string;
}

export interface BadgeDef {
  id: string;
  group: BadgeGroup;
  /** The left-hand segment of a shield, and the card's caption. */
  label: string;
  /** Plain-language explanation, for the catalogue page. */
  meaning: string;
  /** Where the number lives on this site. */
  href: string;
  /** Alt text, with the figure substituted in. */
  alt: (value: string) => string;
  /** Which shapes suit this figure. The first is the default. */
  styles: readonly BadgeStyle[];
  /** A figure its publisher stopped printing: listed last in its group and left off the wall while it has none. */
  stopped?: true;
  /** Listed on the catalogue only while it has a figure: USCIS posts no time and prints no median for some forms. */
  optional?: true;
  resolve: (d: BadgeData) => BadgeFigure | null;
}

const DOL = "Department of Labor";
const STATE = "State Department";
const USCIS = "USCIS";

/** A DOL queue month, as "at Nov 2025". */
function queueMonth(
  label: string,
  id: string,
  href: string,
  meaning: string,
  pick: (d: BadgeData) => string | null | undefined,
  what: string,
  dated: (d: BadgeData) => string | null = (d) => d.dolAsOf,
): BadgeDef {
  return {
    id, group: "DOL queues", label, href, meaning,
    styles: ["shield", "card"],
    alt: (v) => `${what}: DOL is working ${v}`,
    resolve: (d) => {
      const m = shortMonth(pick(d));
      return m ? { value: `at ${m}`, asOf: dated(d), source: DOL } : null;
    },
  };
}

/** A count of records this site holds. */
function recordCount(id: string, label: string, href: string, meaning: string, what: string): BadgeDef {
  return {
    id, group: "The record", label, href, meaning,
    styles: ["card", "shield"],
    alt: (v) => `${v} ${what}`,
    resolve: (d) => {
      const c = d.counts[id];
      return c ? { value: groupDigits(c.value), asOf: c.asOf, source: "PERM Tracker, from federal files" } : null;
    },
  };
}

/** A count USCIS or the State Department printed, dated by the publisher's own quarter or month. */
function publishedCount(id: string, label: string, href: string, meaning: string, what: string, source: string): BadgeDef {
  return {
    id, group: source === STATE ? "State Department" : "USCIS", label, href, meaning,
    styles: ["card", "shield"],
    alt: (v) => `${v} ${what}`,
    resolve: (d) => {
      const c = d.published?.[id];
      return c && c.asOf ? { value: groupDigits(c.value), asOf: c.asOf, source } : null;
    },
  };
}

/** A count of records this site holds, beside a publisher's own. Never without its date. */
function heldCount(id: string, label: string, href: string, meaning: string, what: string, source: string, group: BadgeGroup): BadgeDef {
  return {
    id, group, label, href, meaning,
    styles: ["card", "shield"],
    alt: (v) => `${v} ${what}`,
    resolve: (d) => {
      const c = d.counts[id];
      return c && c.asOf ? { value: groupDigits(c.value), asOf: c.asOf, source } : null;
    },
  };
}

/** A review stage, as a count and as its share of everything pending. */
function stage(id: string, status: string, label: string, where: string, meaning: string): BadgeDef {
  return {
    id, group: "Where cases sit", label, href: "/perm-rfi-audit", meaning,
    styles: ["bar", "card", "shield"],
    alt: (v) => `${v} PERM cases ${where}`,
    resolve: (d) => {
      const s = d.stages[status];
      if (!s) return null;
      const total = d.stagesTotal ?? 0;
      return {
        value: groupDigits(s.cases),
        fraction: total > 0 ? s.cases / total : undefined,
        asOf: s.seenTo,
        source: "DOL's case status",
      };
    },
  };
}

/** The median months USCIS took to decide a form in its newest quarter. */
function median(key: MedianKey, label: string, slug: string, what: string): BadgeDef {
  return {
    id: `uscis-median-${key}`,
    group: "USCIS",
    label,
    href: `/uscis-processing-times/${slug}`,
    meaning: `The median months USCIS took to decide ${what} in its newest quarter: half took less.`,
    styles: ["card", "shield"],
    alt: (v) => `${label} median time to a decision: ${v}`,
    resolve: (d) => {
      const m = d.medians?.[key];
      return m ? { value: monthsPhrase(m.months), asOf: m.asOf, source: USCIS } : null;
    },
  };
}

/** How long one of USCIS's other forms takes: its posted time, or the quarter's median where it posts none. */
function formWait(page: FormPage): BadgeDef {
  return {
    id: `uscis-wait-${page.slug}`,
    group: "USCIS",
    label: page.form,
    href: `/uscis-processing-times/${page.slug}`,
    meaning: `How long USCIS takes on Form ${page.form}, ${page.name}.`,
    styles: ["card", "shield"],
    optional: true,
    alt: (v) => `USCIS time for Form ${page.form}: ${v}`,
    resolve: (d) => {
      const w = d.formWaits?.[page.slug];
      if (!w) return null;
      return {
        value: w.value,
        asOf: w.asOf,
        source: USCIS,
        meaning:
          w.from === "posted"
            ? `The time USCIS posts for Form ${page.form}, ${page.name}, across its categories and offices: it finished 80% of cases within it.`
            : `The median months USCIS took to decide Form ${page.form}, ${page.name}, in its newest quarter: half took less.`,
      };
    },
  };
}

/** The day one of the National Visa Center's steps has reached. */
function nvcDay(key: NvcStepKey, label: string, meaning: string, doing: string): BadgeDef {
  return {
    id: `nvc-${key}`,
    group: "State Department",
    label,
    href: NVC_TIMES_PATH,
    meaning,
    styles: ["card", "shield"],
    alt: (v) => `The National Visa Center is ${doing} ${v}`,
    resolve: (d) => {
      const n = d.nvc?.[key];
      return n ? { value: longDate(n.through) ?? n.through, asOf: n.asOf, source: STATE } : null;
    },
  };
}

/** Cases still waiting, counted by our check of DOL's case status. */
function waiting(id: string, label: string, href: string, meaning: string, what: string): BadgeDef {
  return { ...heldCount(id, label, href, meaning, what, "PERM Tracker, from DOL's case status", "DOL queues") };
}

/** A count from EOIR's case file. */
function court(id: string, label: string, href: string, meaning: string, what: string): BadgeDef {
  return heldCount(id, label, href, meaning, what, "PERM Tracker, from EOIR's case file", "Immigration courts");
}

/** A visa bulletin final-action cutoff, with its own history as a sparkline. */
function cutoff(category: string, country: string, countryLabel: string, chart: "final" | "filing" = "final"): BadgeDef {
  const key = `${category}:${country}`;
  const filing = chart === "filing";
  return {
    id: `bulletin-${filing ? "filing-" : ""}${category.toLowerCase()}-${country}`,
    group: filing ? "Dates for filing" : "Visa bulletin",
    label: `${category} ${countryLabel}${filing ? " filing" : ""}`,
    href: "/visa-bulletin",
    meaning: filing
      ? `The date for filing the State Department published for ${category}, ${countryLabel}. USCIS says each month whether an I-485 may use this chart.`
      : `The final action cutoff the State Department published for ${category}, ${countryLabel}. A priority date earlier than this one has a visa number available.`,
    styles: ["card", "shield"],
    alt: (v) => `${category} ${countryLabel} ${filing ? "date for filing" : "final action date"}: ${v}`,
    resolve: (d) => {
      const c = (filing ? d.filing : d.bulletin)?.[key];
      return c ? { value: c.cutoff, series: c.series, asOf: c.month, source: STATE } : null;
    },
  };
}

const BULLETIN_COUNTRIES: [string, string][] = [
  ["worldwide", "worldwide"],
  ["china", "China"],
  ["india", "India"],
  ["mexico", "Mexico"],
  ["philippines", "Philippines"],
];

export const BADGE_DEFS: readonly BadgeDef[] = [
  // ---- DOL queues -------------------------------------------------------
  {
    ...queueMonth("PERM queue", "perm-queue", "/perm-queue",
      "The filing month DOL's analysts are working through, which shows how far the queue has moved.",
      (d) => d.permQueueMonths.analyst, "PERM queue"),
    // DOL's own month while its page prints one; since Oct 31 2026 it doesn't, and the month comes from our
    // daily read of DOL's case index, named as such, like the stage counts.
    resolve: (d) => {
      const dol = shortMonth(d.permQueueMonths.analyst);
      if (dol) return { value: `at ${dol}`, asOf: d.dolAsOf, source: DOL };
      const ours = shortMonth(d.permLine?.month);
      return ours && d.permLine ? { value: `at ${ours}`, asOf: d.permLine.asOf, source: "DOL's case status" } : null;
    },
  },
  { ...queueMonth("PERM audits", "perm-audits", "/perm-rfi-audit",
    "The filing month DOL is working in audit review, for audited cases. DOL stopped printing it on October 31, 2026, so this badge shows no figure until DOL prints one again.",
    (d) => d.permQueueMonths.audit, "PERM audit review"), stopped: true },
  { ...queueMonth("PERM recon", "perm-recon", "/perm-rfi-audit",
    "The month DOL is working for reconsideration requests, filed after a denial. DOL stopped printing it on October 31, 2026, so this badge shows no figure until DOL prints one again.",
    (d) => d.permQueueMonths.recon, "PERM reconsideration requests"), stopped: true },
  {
    id: "perm-days", group: "DOL queues", label: "PERM decision", href: "/perm-queue#wait",
    meaning: "DOL's published average calendar days from filing to an analyst-review determination.",
    styles: ["shield", "card"],
    alt: (v) => `PERM decision time: ${v.replace(/ avg$/, "")} on average`,
    resolve: (d) => {
      const n = d.analystReviewDays;
      return n !== null && Number.isFinite(n)
        ? { value: `${Math.round(n)} days avg`, asOf: d.dolAsOf, source: DOL }
        : null;
    },
  },
  queueMonth("PERM wage", "pwd-queue", "/tools/pwd-calculator",
    "The month the National Prevailing Wage Center is working for PERM requests set on OEWS wages.",
    (d) => d.pwdMonths["perm-oews"], "PERM prevailing wage requests on OEWS wages", (d) => d.pwdAsOf),
  queueMonth("PERM wage, survey", "pwd-perm-survey", "/tools/pwd-calculator",
    "The same queue for PERM requests set on an employer-provided survey instead of OEWS. It moves on its own.",
    (d) => d.pwdMonths["perm-survey"], "PERM prevailing wage requests on an employer survey", (d) => d.pwdAsOf),
  queueMonth("H-1B wage", "pwd-h1b", "/pwd-cases",
    "The wage-request queue for H-1B, H-1B1 and E-3 petitions.",
    (d) => d.pwdMonths.h1b, "H-1B prevailing wage requests", (d) => d.pwdAsOf),
  queueMonth("H-2B wage", "pwd-h2b", "/pwd-cases",
    "The wage-request queue for H-2B seasonal labour.",
    (d) => d.pwdMonths.h2b, "H-2B prevailing wage requests", (d) => d.pwdAsOf),
  queueMonth("CW-1 wage", "pwd-cw1", "/pwd-cases",
    "The wage-request queue for CW-1, the Northern Mariana Islands transitional worker.",
    (d) => d.pwdMonths.cw1, "CW-1 prevailing wage requests", (d) => d.pwdAsOf),

  // ---- The record -------------------------------------------------------
  {
    ...recordCount("perm-decisions", "PERM decisions", "/methodology",
      "PERM decisions in DOL's published disclosure files.",
      "PERM decisions in DOL's published files"),
    resolve: (d) => {
      const c = d.counts["perm-decisions"];
      if (!c) return null;
      const years = d.permYears ? ` for fiscal years ${d.permYears.first} to ${d.permYears.last}` : "";
      return {
        value: groupDigits(c.value),
        asOf: c.asOf,
        source: "PERM Tracker, from federal files",
        meaning: `PERM decisions in DOL's files${years}.`,
      };
    },
  },
  recordCount("perm-pending", "PERM pending", "/perm-case-status",
    "PERM cases still waiting at DOL, counted from DOL's case status.",
    "PERM cases pending at DOL"),
  recordCount("pwd-determinations", "Wage determinations", "/pwd-cases",
    "Prevailing wage determinations held with the wage DOL set, the figure the live index never returns.",
    "prevailing wage determinations held with the wage DOL set"),
  recordCount("lca-decisions", "LCAs", "/lca-cases",
    "H-1B, H-1B1 and E-3 labor condition applications held with the wage the employer offered.",
    "H-1B, H-1B1 and E-3 LCAs held with the offered wage"),
  recordCount("bulletins-held", "Visa bulletins", "/visa-bulletin",
    "Monthly visa bulletins in the archive, every category and country, back to the first month held.",
    "monthly visa bulletins in the archive"),

  // ---- Where cases sit --------------------------------------------------
  stage("stage-analyst", "ANALYST REVIEW", "In analyst review", "in analyst review",
    "PERM cases sitting in ordinary analyst review, the stage almost every pending case is in."),
  stage("stage-rfi", "RFI ISSUED", "RFI issued", "with an RFI issued",
    "PERM cases where DOL has issued a request for information and is waiting on the answer."),
  stage("stage-hold", "APPLICATION ON HOLD", "On hold", "on hold",
    "PERM cases DOL has placed on hold."),
  stage("stage-recon", "RECONSIDERATION APPEALS", "Reconsideration", "in reconsideration",
    "Denied PERM cases whose reconsideration request is with DOL."),
  stage("stage-balca", "BALCA APPEALS", "At BALCA", "on appeal at BALCA",
    "PERM cases on appeal to the Board of Alien Labor Certification Appeals."),
  stage("stage-nord", "NORD ISSUED", "NORD issued", "with a NORD issued",
    "Denied PERM cases whose request for reconsideration DOL turned down (a Notice of Reconsideration Decision)."),

  // ---- Visa bulletin ----------------------------------------------------
  ...(["EB1", "EB2", "EB3"] as const).flatMap((cat) =>
    BULLETIN_COUNTRIES.map(([country, label]) => cutoff(cat, country, label)),
  ),

  ...(["F1", "F2A", "F2B", "F3", "F4"] as const).flatMap((cat) =>
    BULLETIN_COUNTRIES.map(([country, label]) => cutoff(cat, country, label)),
  ),
  ...(["EB2", "EB3"] as const).flatMap((cat) =>
    BULLETIN_COUNTRIES.filter(([c]) => c === "china" || c === "india").map(([country, label]) => cutoff(cat, country, label, "filing")),
  ),

  // ---- NVC --------------------------------------------------------------
  nvcDay("cases", "NVC new cases", "The day USCIS sent the cases the National Visa Center is creating now.", "creating cases received on"),
  nvcDay("documents", "NVC documents", "The day people submitted the documents the National Visa Center is reviewing now.", "reviewing documents sent on"),
  nvcDay("questions", "NVC questions", "The day of the questions the National Visa Center is answering now.", "answering questions sent on"),

  // ---- Waiting at DOL ---------------------------------------------------
  waiting("pwd-waiting", "PERM wage waiting", "/pwd-cases", "PERM prevailing wage requests still waiting at DOL, from our check of DOL's case status.", "PERM wage requests waiting at DOL"),
  waiting("lca-waiting", "LCAs waiting", "/lca-cases", "H-1B, H-1B1 and E-3 LCAs still waiting at DOL, from our check of DOL's case status.", "LCAs waiting at DOL"),
  waiting("seasonal-waiting", "H-2A, H-2B, CW-1 waiting", "/seasonal-cases", "H-2A, H-2B and CW-1 filings still waiting at DOL, from our check of DOL's case status.", "H-2A, H-2B and CW-1 filings waiting at DOL"),

  // ---- Immigration courts ------------------------------------------------
  court("court-cases", "Court cases waiting", "/immigration-courts", "Cases waiting in the immigration courts, counted from EOIR's case file.", "cases waiting in the immigration courts"),
  court("court-appeals", "Appeals waiting", "/immigration-appeals", "Appeals waiting at the Board of Immigration Appeals, counted from EOIR's case file.", "appeals waiting at the Board of Immigration Appeals"),

  // ---- USCIS and State --------------------------------------------------
  median("i140", "I-140", "i-140", "an I-140"),
  median("i485", "I-485, job-based", "i-485", "an employment-based I-485"),
  median("i130", "I-130", "i-130", "an I-130"),
  median("i765", "I-765 with I-485", "i-765", "a work permit filed with a pending I-485"),
  median("i90", "I-90", "i-90", "an I-90"),
  median("n400", "N-400", "n-400", "an N-400"),
  ...WAIT_FORMS.map(formWait),
  {
    id: "daca-renewal",
    group: "USCIS",
    label: "DACA renewal",
    href: "/daca",
    meaning: "USCIS's posted processing time for a DACA renewal.",
    styles: ["card", "shield"],
    alt: (v) => `DACA renewal, USCIS's posted time: ${v}`,
    resolve: (d) => (d.daca ? { value: monthsPhrase(d.daca.months), asOf: d.daca.asOf, source: USCIS } : null),
  },
  // Counts the agencies printed, each dated by its own quarter or month. The receipt-number sample's approval shares
  // are estimates with a margin, and the estimates' record is a rate this site works out, so neither is a badge: their
  // pages carry the margin and the basis beside the figure.
  publishedCount("uscis-i140-pending", "I-140s pending", "/tools/i140-trends",
    "I-140 petitions pending at USCIS at the end of its newest quarter, as USCIS's quarterly report prints it.",
    "I-140 petitions pending at USCIS", USCIS),
  publishedCount("uscis-i485-eb-pending", "Job-based I-485s pending", "/i485-by-field-office",
    "Employment-based green card applications (I-485) pending at USCIS at the end of its newest quarter, every office together, as USCIS prints it.",
    "employment-based I-485s pending at USCIS", USCIS),
  publishedCount("uscis-awaiting-visa", "Waiting for a visa number", "/i140-awaiting-visa",
    "Approved employment-based petitions waiting for a visa number, every country and category, as USCIS counts them.",
    "approved employment-based petitions waiting for a visa number", USCIS),
  publishedCount("visas-issued-employment", "Job-based visas issued", "/visa-issuances",
    "Employment-based immigrant visas the State Department issued abroad in the newest 12 months it has published, from its monthly tables. Dated by the newest month.",
    "employment-based immigrant visas issued in 12 months", STATE),
  heldCount("timelines-reported", "Reported timelines", "/green-card-timelines",
    "People's own green card timelines PERM Tracker has merged from every place it reads, each person counted once. Self-reported.",
    "people's reported timelines, each person once", "PERM Tracker, from people's own reports", "The record"),
  heldCount("uscis-sample-cases", "USCIS sample", "/uscis-receipt-blocks",
    "USCIS cases in PERM Tracker's large sample of USCIS receipts.",
    "USCIS cases in the receipt-number sample", "PERM Tracker, from a large sample of USCIS receipts", "USCIS"),
];

export const BADGE_KINDS = BADGE_DEFS.map((d) => d.id);
export type BadgeKind = string;

const BY_ID = new Map(BADGE_DEFS.map((d) => [d.id, d]));
export function badgeDef(id: string): BadgeDef | null {
  return BY_ID.get(id) ?? null;
}

export interface BadgeSpec {
  kind: string;
  label: string;
  value: string;
  href: string;
  alt: string;
  asOf: string | null;
  source: string;
  fraction?: number;
  series?: number[];
  meaning?: string;
}

/** The spec for one kind, or null when no figure was published for it. */
export function badgeSpec(kind: string, d: BadgeData): BadgeSpec | null {
  const def = badgeDef(kind);
  if (!def) return null;
  const figure = def.resolve(d);
  if (!figure) return null;
  const stamp = figure.asOf ? `, as of ${longDate(figure.asOf) ?? monthYear(figure.asOf) ?? figure.asOf}` : "";
  return {
    kind: def.id,
    label: def.label,
    value: figure.value,
    href: def.href,
    alt: `${def.alt(figure.value)}${stamp}`,
    asOf: figure.asOf,
    source: figure.source,
    fraction: figure.fraction,
    series: figure.series,
    meaning: figure.meaning,
  };
}
