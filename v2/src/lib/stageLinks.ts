import { OVERVIEW, pageName, sectionForPath, type DataGroup, type SitePage, VISA_TIMES_PAGE, VISA_TIME_PAGES } from "@/lib/siteMap";

/**
 * Where every page leads, by the step of the green card road it's about: written once (N27 section B, Nov 29 2026).
 *
 * Each step's pages link to the step before, the step after, the tool that answers the step's question and the
 * step's email alert, and end with the box that asks for what the reader holds at that step (a PERM case number, a
 * wage request, a USCIS receipt, their priority date, their consulate). The data pages' closing box (DataShell) and
 * every guide and blog post (ArticleCaseBox, ContentCTA) read it, so a page added tomorrow gets its links by living
 * at its address.
 *
 * Two rules every entry keeps, held by stageLinks.test.ts:
 *   - never back to PERM from past it (Nov 26 2026): a reader at the I-140 or later has finished PERM, so no link,
 *     box or alert on those steps asks for a PERM case or sends them to a PERM page;
 *   - never a dead end: every step has a next step, a tool and an alert.
 */

export type Stage =
  /** The whole road at once: which green card fits, the planner, the calculators index. */
  | "road"
  | "pwd"
  | "recruitment"
  | "perm"
  /** Researching a sponsor or a law firm, and PERM's breakdowns. */
  | "employers"
  | "wages"
  | "i140"
  /** Visa availability: the visa bulletin and the priority date. */
  | "visa"
  | "i485"
  | "consular"
  | "after"
  /** Any USCIS receipt: the lookup, its block, people's timelines, every form's times. */
  | "uscis"
  /** One USCIS form no other step owns (an N-600, an I-290B): its times and its tracker lead on from any receipt. */
  | "form"
  /** A family petition (the I-130, the fiancé petition). */
  | "family"
  /** The family bulletin: the wait after an I-130. */
  | "familyVisa"
  /** Temporary work at USCIS: the I-129 and the I-539 beside it. */
  | "nonimmigrant"
  /** DOL's other programs: the H-1B LCA, H-2A, H-2B and CW-1. */
  | "dol"
  | "students"
  /** Asylum at USCIS: the I-589, its clocks and the I-730 for the family, ending at the I-485. */
  | "asylum"
  /** Temporary Protected Status and DACA at USCIS: the I-821 and the I-821D, each renewed for its own period. */
  | "protected";

/** What the box at the end of a page asks for. */
export type ClosingBox = "perm" | "dol" | "wage" | "receipt" | "bulletin" | "consulate";

/** An email alert: where it's signed up for, and what it does, in the reader's words. */
export interface AlertLink {
  href: string;
  label: string;
}

export interface StageLinks {
  stage: Stage;
  /** The step's name, as the road strip shows it. */
  name: string;
  box: ClosingBox;
  /** The step before, for a reader who landed a step early; null at a start, and past PERM where that step is PERM. */
  before: SitePage | null;
  /** The step after: one, or two where the road forks (the I-485 or the consulate). */
  next: readonly SitePage[];
  /** The tool that answers the step's question. */
  tool: SitePage;
  alert: AlertLink;
  /** Pages one step over that a reader at this step asks for next (N27 B.3). */
  also: readonly SitePage[];
}

/** A page by its address, named by the site map; an address the map doesn't name is a mistake the tests catch. */
function page(href: string): SitePage {
  return { href, name: pageName(href) ?? href };
}

const ALERT = {
  perm: { href: "/perm-case-alerts#case", label: "Email me when DOL changes my case" },
  wage: { href: "/perm-case-alerts#wage", label: "Email me when DOL reaches my wage request" },
  employer: { href: "/perm-case-alerts#employer", label: "Email me when an employer's cases change" },
  receipt: { href: "/uscis-case-status", label: "Email me when my USCIS receipt changes" },
  bulletin: { href: "/visa-bulletin#bulletin-alert", label: "Email me when my cutoff moves" },
  familyBulletin: { href: "/visa-bulletin/family#bulletin-alert", label: "Email me when my family cutoff moves" },
} as const satisfies Record<string, AlertLink>;

type Entry = Omit<StageLinks, "stage" | "before" | "next" | "tool" | "also"> & {
  before: string | null;
  next: readonly string[];
  tool: string;
  also?: readonly string[];
};

const ENTRIES: Record<Stage, Entry> = {
  road: { name: "Your whole road", box: "perm", before: null, next: ["/pwd-cases"], tool: "/tools/green-card-timeline", alert: ALERT.perm, also: ["/tools/which-green-card"] },
  pwd: { name: "Wage request", box: "wage", before: null, next: ["/perm-recruitment"], tool: "/tools/pwd-calculator", alert: ALERT.wage, also: ["/tools/wage-levels"] },
  recruitment: { name: "Recruitment", box: "perm", before: "/pwd-cases", next: ["/perm-queue"], tool: "/tools/perm-deadline-calculator", alert: ALERT.perm },
  perm: { name: "PERM", box: "perm", before: "/perm-recruitment", next: ["/uscis-processing-times/i-140"], tool: "/tools/perm-timeline-calculator", alert: ALERT.perm, also: ["/perm-queue", "/perm-cases"] },
  employers: { name: "Sponsors and firms", box: "perm", before: null, next: ["/perm-queue"], tool: "/sponsor-finder", alert: ALERT.employer },
  wages: { name: "Wages", box: "wage", before: null, next: ["/pwd-cases"], tool: "/tools/compare-my-offer", alert: ALERT.wage, also: ["/tools/wage-levels", "/perm-recruitment"] },
  i140: { name: "I-140", box: "receipt", before: null, next: ["/visa-bulletin"], tool: "/tools/uscis-case-inquiry", alert: ALERT.receipt, also: ["/uscis-case-status"] },
  visa: { name: "Visa availability", box: "bulletin", before: "/uscis-processing-times/i-140", next: ["/uscis-processing-times/i-485", "/consular-posts"], tool: "/tools/i485-queue-position", alert: ALERT.bulletin, also: ["/green-card-timelines"] },
  i485: { name: "I-485", box: "receipt", before: "/visa-bulletin", next: ["/tools/n400-early-filing"], tool: "/tools/i485-queue-position", alert: ALERT.receipt, also: ["/uscis-case-status", "/i485-by-field-office", "/green-card-timelines"] },
  consular: { name: "Consular processing", box: "consulate", before: "/visa-bulletin", next: ["/tools/n400-early-filing"], tool: "/visa-wait-times", alert: ALERT.bulletin, also: ["/nvc-processing-times", "/consular-posts", "/nvc-waiting-list"] },
  after: { name: "After the green card", box: "receipt", before: "/uscis-processing-times/i-485", next: ["/uscis-processing-times/n-400"], tool: "/tools/n400-early-filing", alert: ALERT.receipt, also: ["/n400-by-field-office", "/tools/i751-filing-window", "/tools/green-card-renewal"] },
  uscis: { name: "USCIS", box: "receipt", before: null, next: ["/i485-by-field-office"], tool: "/uscis-case-status", alert: ALERT.receipt, also: ["/uscis-receipt-blocks", "/uscis-processing-times", "/green-card-timelines"] },
  form: { name: "USCIS", box: "receipt", before: null, next: ["/uscis-receipt-blocks"], tool: "/uscis-case-status", alert: ALERT.receipt, also: ["/uscis-processing-times", "/uscis-case-statuses"] },
  family: { name: "Family petition", box: "receipt", before: null, next: ["/visa-bulletin/family"], tool: "/tools/i485-queue-position", alert: ALERT.receipt, also: ["/uscis-case-status"] },
  // A family line waits after its I-130, never an I-140; the page carries its own alert form, so its closing box is the receipt's.
  familyVisa: { name: "Visa availability", box: "receipt", before: "/uscis-processing-times/i-130", next: ["/uscis-processing-times/i-485", "/consular-posts"], tool: "/tools/cspa-age-calculator", alert: ALERT.familyBulletin, also: ["/nvc-waiting-list", "/green-card-timelines"] },
  nonimmigrant: { name: "Visa at USCIS", box: "receipt", before: null, next: ["/tools/which-green-card"], tool: "/tools/h1b-six-year-limit", alert: ALERT.receipt, also: ["/uscis-case-status"] },
  dol: { name: "Other DOL filings", box: "dol", before: null, next: ["/tools/which-green-card"], tool: "/tools/h1b-six-year-limit", alert: ALERT.perm, also: ["/lca-wages", "/pwd-cases"] },
  students: { name: "Students and OPT", box: "receipt", before: null, next: ["/h1b-lottery-odds"], tool: "/tools/cap-gap-calculator", alert: ALERT.receipt },
  asylum: { name: "Asylum", box: "receipt", before: null, next: ["/uscis-processing-times/i-485"], tool: "/tools/asylum-clock", alert: ALERT.receipt, also: ["/uscis-processing-times/i-589", "/immigration-courts", "/tools/annual-asylum-fee"] },
  protected: { name: "Asylum, TPS and DACA", box: "receipt", before: null, next: ["/uscis-processing-times"], tool: "/uscis-case-status", alert: ALERT.receipt, also: ["/tps", "/daca"] },
};

function build(stage: Stage): StageLinks {
  const e = ENTRIES[stage];
  return {
    ...e,
    stage,
    before: e.before ? page(e.before) : null,
    next: e.next.map(page),
    tool: page(e.tool),
    also: (e.also ?? []).map(page),
  };
}

export const STAGE_LINKS: Readonly<Record<Stage, StageLinks>> = {
  road: build("road"),
  pwd: build("pwd"),
  recruitment: build("recruitment"),
  perm: build("perm"),
  employers: build("employers"),
  wages: build("wages"),
  i140: build("i140"),
  visa: build("visa"),
  i485: build("i485"),
  consular: build("consular"),
  after: build("after"),
  uscis: build("uscis"),
  form: build("form"),
  family: build("family"),
  familyVisa: build("familyVisa"),
  nonimmigrant: build("nonimmigrant"),
  dol: build("dol"),
  students: build("students"),
  asylum: build("asylum"),
  protected: build("protected"),
};

/** The steps past PERM: nothing on them leads back to it. */
export const PAST_PERM: ReadonlySet<Stage> = new Set<Stage>(["i140", "visa", "i485", "consular", "after", "uscis", "form", "family", "familyVisa"]);

/** Pages read by their address before their menu group, first match wins. */
const BY_ADDRESS: readonly [RegExp, Stage][] = [
  // A form's processing times, its case tracker and its decisions are about the same step. Every form's page sits in the I-140's menu
  // group, so each form a step owns is named here, and the rest read as a form of their own.
  [/^\/uscis-(processing-times|case-status|decisions)\/(i-485|i-765|i-131)$/, "i485"],
  [/^\/uscis-(processing-times|case-status|decisions)\/(n-400|n-336|n-648|i-751|i-829|i-90|i-407)$/, "after"],
  [/^\/n400-by-field-office(\/|$)/, "after"],
  [/^\/immigration-by-state(\/|$)/, "uscis"],
  [/^\/uscis-(processing-times|case-status|decisions)\/(i-130|i-129f)$/, "family"],
  [/^\/visa-bulletin\/family$/, "familyVisa"],
  // A family line's own page (f1 to f4) waits after an I-130, as the family bulletin's does.
  [/^\/visa-bulletin\/categories\/f(?:1|2a|2b|3|4)-/, "familyVisa"],
  [/^\/uscis-(processing-times|case-status|decisions)\/(i-129|i-129cw|i-539|i-102)$/, "nonimmigrant"],
  // H-4 is filed at USCIS too, for the same reason.
  [/^\/h-4-visa$/, "nonimmigrant"],
  // A re-entry permit is a green card holder's.
  [/^\/reentry-permit-processing-time$/, "after"],
  // Coming back through an airport or a land crossing is a visa holder's step, not one of DOL's filings their menu
  // group reads as.
  [/^\/(airport|border)-wait-times(\/|$)/, "nonimmigrant"],
  [/^\/uscis-(processing-times|case-status|decisions)\/i-824$/, "consular"],
  [/^\/(uscis-(processing-times|case-status|decisions)\/(i-589|i-730)|tools\/(asylum-clock|annual-asylum-fee))$/, "asylum"],
  // TPS and DACA's form pages are USCIS processing-time pages, read as the protection stage like the pages themselves.
  [/^\/(tps|daca|humanitarian-parole|refugee-admissions|uscis-(processing-times|case-status|decisions)\/i-821d?)$/, "protected"],
  [/^\/uscis-(processing-times|case-status|decisions)\/(i-140|i-360|i-526e?)$/, "i140"],
  [/^\/uscis-(processing-times|case-status|decisions)\/[a-z]+-\d+[a-z]*$/, "form"],
  [/^\/uscis-processing-times(\/|$)/, "uscis"],
  [/^\/(uscis-rfe-rates|uscis-case-status|uscis-receipt-blocks|green-card-timelines|tools\/green-card-fees|tools\/rfe-response-deadline|tools\/which-uscis-form)(\/|$)/, "uscis"],
  [/^\/(visa-refusals|visa-wait-times|221g-administrative-processing|ceac-visa-status|nvc-processing-times)(\/|$)/, "consular"],
  [/^\/tools\/ead-extension$/, "i485"],
  [/^\/tools\/(green-card-timeline|which-green-card)$/, "road"],
  // The no-employer page is about choosing a path that skips PERM (a self-petition is the person's own I-140), so it
  // reads as the whole road, like the quiz it carries, never "You're here: PERM".
  [/^\/self-petition$/, "road"],
  [/^\/(perm-case-status|perm-case-alerts|case-search)(\/|$)/, "perm"],
];

const BY_GROUP: Record<DataGroup | "Calculators", Stage> = {
  // "Your case" pages are each read by their address above; one that isn't is a PERM case page.
  "Your case": "perm",
  "Wage request": "pwd",
  Recruitment: "recruitment",
  PERM: "perm",
  "I-140": "i140",
  "Visa availability": "visa",
  "I-485": "i485",
  "Consular processing": "consular",
  "After the green card": "after",
  "Employers and firms": "employers",
  Breakdowns: "employers",
  Wages: "wages",
  "Other visas": "dol",
  // The courts, asylum, TPS and DACA: the protection roads' own stage.
  "Asylum, TPS and DACA": "protected",
  "Students and OPT": "students",
  Calculators: "road",
};

/** A visa's petition is at USCIS, though their menu group (Other visas) reads as DOL's filings. */
const VISA_TIME_ADDRESSES: ReadonlySet<string> = new Set([VISA_TIMES_PAGE, ...Object.values(VISA_TIME_PAGES)].map((p) => p.href));

/** The step a public page is about, or null off the data pages (the hub is the whole road). */
export function stageForPath(pathname: string): Stage | null {
  const path = pathname.split(/[?#]/)[0]!.replace(/\/+$/, "") || "/";
  if (path === OVERVIEW.href) return "road";
  for (const [re, stage] of BY_ADDRESS) if (re.test(path)) return stage;
  if (VISA_TIME_ADDRESSES.has(path)) return "nonimmigrant";
  const section = sectionForPath(path);
  return section ? BY_GROUP[section.group] : null;
}

/** A trip's pages (the line at an airport or a land crossing) sit beside a visa but are no step of it, so none draws "You're here". */
const TRIP_PAGES = /^\/(airport|border)-wait-times(\/|$)/;

export function drawsStageRoad(pathname: string): boolean {
  return !TRIP_PAGES.test(pathname);
}

/** The box a page ends with: its step's, or the PERM case box off the data pages. */
export function closingBoxFor(pathname: string): ClosingBox {
  const stage = stageForPath(pathname);
  return stage ? STAGE_LINKS[stage].box : "perm";
}

/**
 * The step a guide or blog post is about, from its address and topic: the box at its top and the next step at its
 * end follow it, so an article on the I-485 never ends asking for a PERM case number. An update post names the page
 * it announces (`href`), so it takes that page's step when the page has one.
 */
export function articleStage(slug: string, category: string | undefined, href?: string): Stage {
  const announced = href ? stageForPath(href) : null;
  if (announced) return announced;
  // Whole words of the address only: "read-the-denial-rates" holds "ead" and isn't about a work permit.
  const padded = `-${slug.toLowerCase()}-`;
  const has = (...words: string[]) => words.some((w) => padded.includes(`-${w}-`));
  if (has("visa-bulletin", "priority-date", "eb2-india", "retrogressed", "green-card-line")) return "visa";
  if (has("nvc", "ds-260", "immigrant-visa", "visa-integrity", "consulate", "consular")) return "consular";
  if (has("i485", "i-485", "ead", "advance-parole", "i693", "i-693", "waiting-on-your-green-card")) return "i485";
  if (has("i140", "i-140")) return "i140";
  if (has("i-130a")) return "family";
  if (has("derived-citizen", "i-751", "renewing-a-green-card")) return "after";
  if (has("age-out")) return "family";
  if (has("visa-refusal")) return "consular";
  if (has("cap-gap")) return "students";
  if (has("uscis", "receipt-number")) return "uscis";
  if (has("opt")) return "students";
  if (has("lca", "h2a", "h2b", "cw1", "weighted-lottery")) return "dol";
  if (has("prevailing-wage", "soc-code", "perm-wages", "wage-data")) return "pwd";
  if (category === "seasonal") return "dol";
  if (category === "green-card") return "uscis";
  if (category === "wages") return "pwd";
  // Last, so an article already matched above keeps its step; an address naming PERM stays on PERM.
  if (has("immigration-court", "court-case", "judge", "asylum", "tps", "daca", "border-encounter", "detention")) return "protected";
  if (has("o-1b")) return "nonimmigrant";
  if (has("h1b", "h-1b", "h-1b1", "h4", "l1", "o1", "tn") && !has("perm")) return "dol";
  return "perm";
}

/** An address on the PERM side of the road: a reader past PERM is never sent to one. */
const PERM_SIDE = /^\/(perm-|pwd-|case-search|tools\/(perm-|pwd-|rfi-deadline))/;

/**
 * What's wrong with a step's entry, in words, or nothing: the gate over every step (stageLinks.test.ts), written here
 * so the test can plant a wrong entry and see it caught.
 */
export function stageProblems(links: StageLinks, pastPerm: boolean): string[] {
  const out: string[] = [];
  if (links.next.length === 0) out.push(`${links.stage}: no next step`);
  const named = [links.before, ...links.next, links.tool, ...links.also].filter((p): p is SitePage => p !== null);
  for (const p of named) if (p.name === p.href) out.push(`${links.stage}: ${p.href} has no name in the site map`);
  if (pastPerm) {
    if (links.box === "perm" || links.box === "dol" || links.box === "wage") out.push(`${links.stage}: past PERM, but ends with the ${links.box} box`);
    for (const href of [...named.map((p) => p.href), links.alert.href]) {
      if (PERM_SIDE.test(href)) out.push(`${links.stage}: past PERM, but links ${href}`);
    }
  }
  return out;
}

/**
 * The links a page shows for its step: the step before, the next, the tool and the pages one step over, less the
 * page itself and any link twice.
 */
export function linksFor(stage: Stage, pathname: string): { before: SitePage | null; next: SitePage[]; tool: SitePage | null; also: SitePage[] } {
  const here = pathname.split(/[?#]/)[0]!.replace(/\/+$/, "") || "/";
  const links = STAGE_LINKS[stage];
  const seen = new Set<string>([here]);
  const keep = (p: SitePage | null): SitePage | null => {
    if (!p || seen.has(p.href)) return null;
    seen.add(p.href);
    return p;
  };
  const next = links.next.map(keep).filter((p): p is SitePage => p !== null);
  const before = keep(links.before);
  const tool = keep(links.tool);
  const also = links.also.map(keep).filter((p): p is SitePage => p !== null);
  return { before, next, tool, also };
}

/** Pages that carry their own case box, so the closing one would repeat it. */
const OWN_LOOKUP: readonly RegExp[] = [
  // The hub leads with the one case box.
  /^\/today$/,
  /^\/perm-case-status/,
  /^\/uscis-case-status/,
  // The bulletin's own pages and the place-in-line page carry the bulletin alert already.
  /^\/visa-bulletin/,
  /^\/tools\/i485-queue-position/,
  /^\/eb-1-green-card$/,
  // The H-4 page carries its own receipt box.
  /^\/h-4-visa$/,
  /^\/perm-case-alerts$/,
  /^\/case-search/,
  /^\/perm-employers\/(?!compare$|under-review$|browse$)[^/]+$/,
  /^\/perm-attorneys\/(?!browse$)[^/]+$/,
  // A filing month draws it under its answer. A filing day has only its list, so the frame closes it.
  /^\/perm-queue\/\d{4}-\d{2}$/,
  // These draw their step's box beside their answer, where the reader is, and end without a second one.
  /^\/uscis-decisions$/,
  /^\/i485-by-field-office$/,
  /^\/immigration-by-state\//,
  /^\/perm-rfi-audit(\/|$)/,
  /^\/consular-posts$/,
  /^\/(self-petition|nvc-processing-times|nvc-waiting-list|visa-refusals|uscis-first-in-first-out)$/,
  /^\/(perm-decision-activity|perm-layoff-disclosures)$/,
  /^\/(uscis-rfe-rates|visa-issuances|i140-awaiting-visa|daca|perm-denial-risk|perm-by-state)$/,
];

/** Whether the data pages' frame (DataShell) ends this page with the box for its step. A page it does this for draws none of its own. */
export function closesWithShellBox(pathname: string): boolean {
  return stageForPath(pathname) !== null && !OWN_LOOKUP.some((re) => re.test(pathname));
}

/** The consulate box's two ways on. A box never links to the page it stands on, a part of it included. */
export const CONSULATE_BOX_LINKS: readonly AlertLink[] = [
  { href: "/consular-posts", label: "Find your consulate" },
  { href: "/nvc-waiting-list", label: "The National Visa Center's backlog" },
];

export function consulateBoxLinks(pathname: string): AlertLink[] {
  const here = pathname.split(/[?#]/)[0]!.replace(/\/+$/, "") || "/";
  // A consulate's own page is where "Find your consulate" leads, so that page counts as standing on it.
  return CONSULATE_BOX_LINKS.filter((l) => l.href !== here && !(l.href === "/consular-posts" && here.startsWith("/consular-posts/")));
}

/** Whether a box's link (with or without its #part) is to the page the box stands on. */
export function linksToItsOwnPage(href: string, pathname: string): boolean {
  const page = (p: string) => p.split(/[?#]/)[0]!.replace(/\/+$/, "") || "/";
  return page(href) === page(pathname);
}
