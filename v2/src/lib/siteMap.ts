import { ROAD_MENU_GROUPS, type RoadMenuGroup } from "@/lib/road";

/**
 * The public site's map: every page's one name, and where each one sits.
 *
 * ONE SOURCE (Oct 14 2026). The header, the road menu, each data page's section menu, the breadcrumbs, the search
 * palette and the footer all read this, so a page is called the same thing everywhere it appears. Before, the side
 * menu, the footer, the palette and each page's heading named pages separately, and one page could be "Daily
 * activity" in a menu, "Decision activity" in search and something else in its H1.
 *
 * The site's jobs, by how much they're asked for (the demand study, Dec 1 2026): my PERM case; does this employer
 * sponsor; my wage request; has DOL reached my month; the visa bulletin; what my USCIS update means; the I-485. The
 * header carries the first of them as its top tasks beside the one search box; the menu holds every page in the steps
 * of the process, in order (owner, Oct 27 2026: one list, by step), each step's calculators beside its data, so the
 * menu, the section menus, the hub (/today) and the calculators index all read the same groups.
 */

export interface SitePage {
  href: string;
  /** The page's one name: the menus, the trail, search and its H1 use it. */
  name: string;
}

/**
 * The processing time pages by visa (src/lib/visaClasses.ts says what each draws): the list page, and each class's page
 * with its one name. The O-1's page is in the menu on its own; the others are reached from the list.
 */
export const VISA_TIMES_PAGE: SitePage = { href: "/visa-processing-times", name: "Visa processing times" };
export const VISA_TIME_PAGES = {
  o1: { href: "/o1-visa-processing-time", name: "O-1 visa processing time" },
  l1: { href: "/l-1-visa-processing-time", name: "L-1 visa processing time" },
  e2: { href: "/e-2-visa-processing-time", name: "E-2 visa processing time" },
  tn: { href: "/tn-visa-processing-time", name: "TN visa processing time" },
  p1: { href: "/p-1-visa-processing-time", name: "P-1 visa processing time" },
  r1: { href: "/r-1-visa-processing-time", name: "R-1 visa processing time" },
  student: { href: "/f-1-change-of-status-processing-time", name: "F-1 change of status processing time" },
  b2: { href: "/b-2-extension-processing-time", name: "B-2 extension processing time" },
  reentry: { href: "/reentry-permit-processing-time", name: "Re-entry permit processing time" },
} as const satisfies Record<string, SitePage>;
/** The class pages reached from the list page alone. */
const LISTED_TIME_PAGES: readonly SitePage[] = Object.values(VISA_TIME_PAGES).filter((p) => p !== VISA_TIME_PAGES.o1);

/**
 * The Data menu's groups: the reader's own case, then the steps of the process (named once, in src/lib/road.ts), then
 * the rest.
 */
export type DataGroup =
  | "Your case"
  | RoadMenuGroup
  | "After the green card"
  | "Employers and firms"
  | "Breakdowns"
  | "Wages"
  | "Other visas"
  | "Asylum, TPS and DACA"
  | "Students and OPT";

/** The keys the data pages are known by (entity pages name their index by one). */
export type DataSection =
  | "case-status"
  | "all-cases"
  | "cases"
  | "pwd-cases"
  | "lca-cases"
  | "seasonal-cases"
  | "uscis-case-status"
  | "uscis-blocks"
  | "processing-times"
  | "timeline-calculator"
  | "queue"
  | "updates"
  | "activity"
  | "filings"
  | "pwd-wait"
  | "uscis-times"
  | "timelines"
  | "employers"
  | "attorneys"
  | "sponsor-finder"
  | "recruitment"
  | "compare-employers"
  | "h1b-employers"
  | "firm-rankings"
  | "cap-exempt"
  | "layoff-answers"
  | "case-alerts"
  | "opt-employers"
  | "opt-tracker"
  | "first-in"
  | "employers-under-review"
  | "layoffs"
  | "debarments"
  | "wages"
  | "lca-wages"
  | "wage-levels"
  | "soc-codes"
  | "bright-outlook"
  | "compare-offer"
  | "wage-sources"
  | "visa-bulletin"
  | "green-card-line"
  | "awaiting-visa"
  | "niw-time"
  | "i485-offices"
  | "state-offices"
  | "uscis-silent-updates"
  | "uscis-account-reader"
  | "nvc-waiting-list"
  | "nvc-times"
  | "visa-issuances"
  | "consular-posts"
  | "consulate-interview"
  | "visa-wait-times"
  | "border-wait-times"
  | "airport-wait-times"
  | "visa-refusals"
  | "ceac-status"
  | "admin-processing"
  | "risk"
  | "rfi-audit"
  | "uscis-rfe"
  | "by-state"
  | "by-city"
  | "by-industry"
  | "by-country"
  | "h1b-lottery"
  | "calculators"
  | "green-card-timeline"
  | "which-green-card"
  | "which-uscis-form"
  | "self-petition"
  | "uscis-decisions"
  | "immigration-courts"
  | "ice-detention"
  | "border-encounters"
  | "court-decisions"
  | "immigration-judges"
  | "immigration-appeals"
  | "asylum-clock"
  | "annual-asylum-fee"
  | "i589-time"
  | "unlawful-presence"
  | "green-card-renewal"
  | "pwd-validity"
  | "deadlines"
  | "rfi-deadline"
  | "i140-wait"
  | "premium"
  | "i140-trends"
  | "retention"
  | "eb2-vs-eb3"
  | "fees"
  | "ead-extension"
  | "eb1"
  | "h4"
  | "job-change"
  | "i485-time"
  | "ead-time"
  | "ap-time"
  | "uscis-inquiry"
  | "lottery-calculator"
  | "six-year-limit"
  | "o1-time"
  | "visa-times"
  | "tps"
  | "daca"
  | "cspa-age"
  | "wage-violations"
  | "cap-gap"
  | "rfe-deadline"
  | "n400-early-filing"
  | "n400-physical-presence"
  | "n400-offices"
  | "service-centers"
  | "i751-window";

export interface DataNavSection extends SitePage {
  key: DataSection;
  /** Kept as `label` for the readers that grew up on the old menu. */
  label: string;
  group: DataGroup | "Calculators";
  /** A calculator: it works something out from the reader's own inputs, and the calculators index lists it. */
  tool?: true;
  /** A calculator's job in a few words, wherever the calculators are listed with what they do. */
  does?: string;
  /**
   * False for a page the sidebar, the rail and "In this section" list under its step, but the header's menu leaves to
   * the one page that answers its question there: /perm-cases is a preset of the one case search, and the menu's case
   * search is "Search every case" (Dec 9 2026).
   */
  menu?: false;
  /**
   * Older addresses whose pages still belong here: a section of a page (href "/perm-queue#today") matches no address
   * of its own, so the pages left under its old one (/perm-updates/<day>) are named here.
   */
  paths?: readonly string[];
}

const s = (key: DataSection, group: DataNavSection["group"], name: string, href: string): DataNavSection => ({
  key,
  group,
  name,
  label: name,
  href,
});
/** A calculator's entry, with what it does. */
const t = (key: DataSection, group: DataGroup, name: string, href: string, does: string): DataNavSection => ({
  ...s(key, group, name, href),
  tool: true,
  does,
});

/**
 * The hub, the parent of every group: where each step stands today, then every data page. One page with one name,
 * the same in the menu, the rail, the trail, its H1 and llms.txt; the old address /tools answers 308 to it.
 */
export const OVERVIEW = { key: "overview" as const, name: "Where every step stands", label: "Where every step stands", href: "/today" };

/** Where the calculators live: one under this prefix with no entry of its own falls under Calculators. */
const TOOLS_PREFIX = "/tools";

/** The calculators index: the section a calculator page without its own entry falls under. */
export const CALCULATORS = s("calculators", "Calculators", "Calculators", "/calculators");

export const SECTIONS: DataNavSection[] = [
  // Named for the phrase people search: on Oct 28 2026 Search Console showed "perm case status" finding the homepage first.
  s("case-status", "Your case", "PERM case status", "/perm-case-status"),
  s("case-alerts", "Your case", "Email alerts", "/perm-case-alerts"),
  s("all-cases", "Your case", "Search every case", "/case-search"),
  t("green-card-timeline", "Your case", "Green card timeline and planner", "/tools/green-card-timeline", "Every step dated from your own dates, with the fees."),
  t("which-green-card", "Your case", "Which green card fits", "/tools/which-green-card", "The categories your job points to."),
  // A data page (approval rates, tests, reported times), so it isn't counted as a calculator; the category chooser it
  // carries is its own calculator, "Which green card fits".
  s("self-petition", "Your case", "Green card without an employer", "/self-petition"),
  t("fees", "Your case", "Green card government fees", "/tools/green-card-fees", "USCIS's fees for the whole case."),
  s("uscis-case-status", "Your case", "USCIS case status", "/uscis-case-status"),
  s("uscis-blocks", "Your case", "USCIS receipt blocks", "/uscis-receipt-blocks"),
  s("timelines", "Your case", "Reported green card timelines", "/green-card-timelines"),

  s("pwd-cases", "Wage request", "Wage requests", "/pwd-cases"),
  t("pwd-wait", "Wage request", "Wage request wait", "/tools/pwd-calculator", "How many wage requests sit ahead of yours."),
  t("wage-levels", "Wage request", "Prevailing wage levels", "/tools/wage-levels", "DOL's four levels for a job and an area, read live."),
  t("pwd-validity", "Wage request", "Wage determination validity", "/tools/pwd-validity", "The day a determination expires, and which rule set it."),

  s("recruitment", "Recruitment", "PERM recruitment", "/perm-recruitment"),
  t("deadlines", "Recruitment", "PERM deadlines", "/tools/perm-deadline-calculator", "The recruitment window, the quiet period and the filing window."),
  s("layoff-answers", "Recruitment", "Layoffs reported on PERM", "/perm-layoff-disclosures"),

  // A preset of the one case search (Dec 9 2026): the PERM step's sidebar and rail keep it, and the header's menu
  // names one case search, "Search every case".
  { ...s("cases", "PERM", "Browse decided PERM cases", "/perm-cases"), menu: false },
  // Three sections of the PERM board (since Dec 1 2026; the old addresses answer 308 to them): each keeps its name in
  // the menu, so a reader who knew it finds it where it was.
  s("processing-times", "PERM", "PERM processing times", "/perm-queue#wait"),
  t("timeline-calculator", "PERM", "PERM timeline calculator", "/tools/perm-timeline-calculator", "The likely decision day and its range."),
  s("queue", "PERM", "PERM backlog", "/perm-queue"),
  // One day on one screen, and under it the long record (DOL's pace by week, every day and both sources). The
  // long record was moved to Breakdowns for a day to keep this group at nine, and a reader who knew where it was
  // didn't find it: a page keeps its place in the menu, and the group holds ten.
  { ...s("updates", "PERM", "Today's decisions", "/perm-queue#today"), paths: ["/perm-updates"] },
  s("activity", "PERM", "Decisions over time", "/perm-decision-activity"),
  s("filings", "PERM", "Filed each day", "/perm-queue#filings"),
  s("risk", "PERM", "Denial rates", "/perm-denial-risk"),
  s("rfi-audit", "PERM", "RFIs, audits and appeals", "/perm-rfi-audit"),
  t("rfi-deadline", "PERM", "RFI and audit deadline", "/tools/rfi-deadline", "Thirty days from the date on DOL's letter."),

  s("uscis-times", "I-140", "USCIS processing times", "/uscis-processing-times"),
  t("uscis-inquiry", "I-140", "When will USCIS decide my case?", "/tools/uscis-case-inquiry", "When USCIS decides cases like yours, and when you can ask."),
  // The queue calculator's own page until Dec 23 2026; its address answers 308 to the queue on the form's page.
  t("i140-wait", "I-140", "I-140 processing time", "/uscis-processing-times/i-140", "USCIS's times, the queue by category, and the premium clock."),
  t("premium", "I-140", "Premium processing", "/premium-processing", "When a premium case should come back, and the last day USCIS has."),
  // The I-140 step's page for one category (Dec 9 2026): the NIW's own time, answered on its first screen.
  s("niw-time", "I-140", "NIW processing time", "/niw-processing-time"),
  // USCIS's quarterly series, asking nothing of the reader: a data page, listed on /calculators with the explorers.
  s("i140-trends", "I-140", "I-140 trends", "/tools/i140-trends"),
  s("uscis-rfe", "I-140", "USCIS RFE rates", "/uscis-rfe-rates"),
  // Any USCIS form can draw a request for evidence; it sits beside the RFE rates, as the PERM's own RFI deadline sits
  // beside DOL's RFI page.
  t("rfe-deadline", "I-140", "USCIS RFE response deadline", "/tools/rfe-response-deadline", "The day USCIS must receive your answer."),
  // Changing jobs turns on the I-140's clocks, so the check sits beside the retention calculator's exact days.
  t("job-change", "I-140", "Changing jobs or laid off?", "/tools/job-change-check", "What a new job or a layoff does to your case."),
  t("retention", "I-140", "Priority date retention", "/tools/job-change-check#exact-days", "When the date is kept, and when an I-485 can move."),

  s("visa-bulletin", "Visa availability", "Visa bulletin", "/visa-bulletin"),
  // One page for "where am I in the line?" (Dec 13 2026): the priority date calculator, the green card line and the
  // I-485 queue position answer 308 to it, each to its own part, at the address readers used most.
  t("green-card-line", "Visa availability", "Your place in the green card line", "/tools/i485-queue-position", "Your date against both charts, and everyone ahead of it."),
  // A child's age is fixed the month a visa number is available (moved Dec 26 2026, when the I-140 group took premium
  // processing at its ten).
  t("cspa-age", "Visa availability", "Will my child age out?", "/tools/cspa-age-calculator", "Whether a child still counts as under 21."),
  t("eb2-vs-eb3", "Visa availability", "EB-2 or EB-3", "/tools/eb2-vs-eb3", "Which line has fewer people ahead of your date."),
  // The EB-1 page sits with the line: the I-140 group is at its ten.
  s("eb1", "Visa availability", "EB-1 green card", "/eb-1-green-card"),
  // Approved I-140s waiting for a visa number are the line itself (moved Dec 9 2026, when the I-140 group took the NIW
  // page at its ten).
  s("awaiting-visa", "Visa availability", "I-140s awaiting a visa", "/i140-awaiting-visa"),
  s("i485-offices", "I-485", "I-485 by field office", "/i485-by-field-office"),
  // The I-140 group is at its ten, so the centers sit with the I-485's offices, which list them too.
  s("service-centers", "I-485", "USCIS service centers", "/uscis-service-centers"),
  s("i485-time", "I-485", "I-485 processing time", "/uscis-processing-times/i-485"),
  s("ead-time", "I-485", "I-765 processing time", "/uscis-processing-times/i-765"),
  s("ap-time", "I-485", "I-131 processing time", "/uscis-processing-times/i-131"),
  s("uscis-decisions", "I-485", "USCIS decisions by day", "/uscis-decisions"),
  s("first-in", "I-485", "First in, first out?", "/uscis-first-in-first-out"),
  // The work permit rides on the I-485, so the check of its extension sits with the I-765's time.
  t("ead-extension", "I-485", "Was my work permit extended?", "/tools/ead-extension", "Whether a renewal keeps work authorization."),
  s("uscis-silent-updates", "I-485", "USCIS silent updates", "/uscis-silent-updates"),
  s("uscis-account-reader", "I-485", "USCIS API case tracker", "/uscis-account-reader"),
  s("nvc-times", "Consular processing", "NVC processing times", "/nvc-processing-times"),
  s("nvc-waiting-list", "Consular processing", "NVC waiting list", "/nvc-waiting-list"),
  s("visa-issuances", "Consular processing", "Visas issued", "/visa-issuances"),
  s("consular-posts", "Consular processing", "Consulates", "/consular-posts"),
  // At the consulate since Dec 9 2026, where a refusal's ground (public charge, 221(g)) is met, and the step its links
  // already read it as (stageLinks.ts): Other visas reached ten pages again with the O-1 processing time.
  s("visa-refusals", "Consular processing", "Why visas are refused", "/visa-refusals"),
  s("ceac-status", "Consular processing", "CEAC visa status", "/ceac-visa-status"),
  s("admin-processing", "Consular processing", "221(g) administrative processing", "/221g-administrative-processing"),
  // The interview at a consulate, the step its links already read it as and the consulate step's tool (Dec 14 2026,
  // when TPS and DACA joined Other visas).
  s("visa-wait-times", "Consular processing", "Visa interview waits", "/visa-wait-times"),
  // A calculator in two parts: the reader picks a consulate here, and its page works out a date from their own month.
  // Beside why visas are refused: the 3 and 10-year bars are met at the interview, after a person has left.
  t("unlawful-presence", "Consular processing", "Unlawful presence calculator", "/tools/unlawful-presence", "Whether the 3 or 10-year bar applies, and when it ends."),
  t("consulate-interview", "Consular processing", "When will my interview be scheduled?", "/consular-posts#interview","When NVC should reach the month your documents were accepted, at your consulate."),

  // The steps past the green card: removing the conditions on a two-year card, then citizenship.
  t("i751-window", "After the green card", "I-751 filing window", "/tools/i751-filing-window", "The 90 days to file to remove conditions."),
  t("green-card-renewal", "After the green card", "Green card renewal window", "/tools/green-card-renewal", "The first day you can file the I-90."),
  t("n400-early-filing", "After the green card", "N-400 early filing date", "/tools/n400-early-filing", "The first day you can apply for citizenship."),
  t("n400-physical-presence", "After the green card", "N-400 physical presence calculator", "/tools/n400-physical-presence", "Your days in the US against what the N-400 needs."),
  t("n400-offices", "After the green card", "N-400 processing time by field office", "/n400-by-field-office", "When yours is likely decided, at your office."),

  s("employers", "Employers and firms", "Employers", "/perm-employers"),
  s("attorneys", "Employers and firms", "Find a PERM law firm", "/perm-attorneys"),
  s("firm-rankings", "Employers and firms", "Law firm rankings", "/law-firm-rankings"),
  s("sponsor-finder", "Employers and firms", "Find a green card sponsor", "/sponsor-finder"),
  s("compare-employers", "Employers and firms", "Compare employers", "/perm-employers/compare"),
  s("employers-under-review", "Employers and firms", "Employers under review", "/perm-employers/under-review"),
  s("h1b-employers", "Employers and firms", "Top H-1B employers", "/h1b-employers"),
  s("layoffs", "Employers and firms", "Layoff notices", "/layoffs"),
  s("debarments", "Employers and firms", "Debarments", "/debarments"),
  s("cap-exempt", "Employers and firms", "H-1B cap-exempt employers", "/h1b-cap-exempt-employers"),

  s("by-state", "Breakdowns", "By state", "/perm-by-state"),
  s("by-city", "Breakdowns", "By city", "/perm-cities"),
  s("state-offices", "Breakdowns", "Offices and courts by state", "/immigration-by-state"),
  s("by-industry", "Breakdowns", "By industry", "/perm-industries"),
  s("by-country", "Breakdowns", "By citizenship", "/perm-countries"),

  s("wages", "Wages", "PERM wages", "/perm-wages"),
  s("lca-wages", "Wages", "H-1B salary lookup", "/lca-wages"),
  t("compare-offer", "Wages", "Compare my offer", "/tools/compare-my-offer", "Where an offer sits among certified filings."),
  s("wage-sources", "Wages", "H-1B wage sources", "/lca-wage-sources"),
  // A lookup of what employers filed, so it isn't counted as a calculator; /calculators lists it with the explorers.
  s("soc-codes", "Wages", "Find a SOC code", "/soc-codes"),
  s("bright-outlook", "Wages", "Fast-growing jobs", "/bright-outlook-jobs"),
  // Wage violations sit with the wages (Dec 7 2026): Other visas reached its ten pages with the asylum clock.
  s("wage-violations", "Wages", "Visa wage violations", "/wage-violations"),

  // Every form is filed from somewhere on the road; the I-485 group and "Your case" are full.
  t("which-uscis-form", "Other visas", "Which USCIS form do I need", "/tools/which-uscis-form", "A few questions, then the form and its fee."),
  s("lca-cases", "Other visas", "H-1B LCAs", "/lca-cases"),
  s("h1b-lottery", "Other visas", "H-1B lottery odds", "/h1b-lottery-odds"),
  t("six-year-limit", "Other visas", "H-1B six-year limit", "/tools/h1b-six-year-limit", "The end of six years and the 365-day rule."),
  // Addressed as visa classes are on this site (h1b-employers, h1b-lottery-odds): the class without its hyphen.
  { ...s("visa-times", "Other visas", VISA_TIMES_PAGE.name, VISA_TIMES_PAGE.href), paths: LISTED_TIME_PAGES.map((p) => p.href) },
  s("o1-time", "Other visas", VISA_TIME_PAGES.o1.name, VISA_TIME_PAGES.o1.href),
  s("seasonal-cases", "Other visas", "H-2A, H-2B or CW-1 filings", "/seasonal-cases"),
  s("h4", "Other visas", "H-4 visa and work permit", "/h-4-visa"),
  // A trip over the land border: the crossing an H-1B or TN worker makes on a visa, so it sits with the other visas.
  s("border-wait-times", "Other visas", "Border wait times", "/border-wait-times"),
  // Coming back through an airport, the other half of a trip for a stamp.
  s("airport-wait-times", "Other visas", "Airport wait times", "/airport-wait-times"),
  // Protection and the courts in a group of their own (Dec 14 2026): immigration court, asylum, Temporary Protected
  // Status and DACA, the roads that don't start with an employer or a relative.
  s("immigration-courts", "Asylum, TPS and DACA", "Immigration court backlog", "/immigration-courts"),
  // EOIR's decisions counted any way, the master search opened on the courts (Dec 14 2026).
  s("court-decisions", "Asylum, TPS and DACA", "Immigration court decisions", "/immigration-courts/explore"),
  s("immigration-judges", "Asylum, TPS and DACA", "Immigration judges", "/immigration-judges"),
  // The Board that reviews the judges' decisions (Dec 23 2026).
  s("immigration-appeals", "Asylum, TPS and DACA", "BIA appeals", "/immigration-appeals"),
  // ICE's detention statistics beside the courts (Dec 21 2026): people held each month and each facility.
  s("ice-detention", "Asylum, TPS and DACA", "ICE detention", "/ice-detention"),
  s("border-encounters", "Asylum, TPS and DACA", "Border encounters", "/border-encounters"),
  // The page about an asylum application itself opens the asylum pages: its times, each asylum office, and what people report.
  s("i589-time", "Asylum, TPS and DACA", "I-589 processing time", "/uscis-processing-times/i-589"),
  t("asylum-clock", "Asylum, TPS and DACA", "Asylum work permit clock", "/tools/asylum-clock", "When you can file for a work permit after applying for asylum."),
  t("annual-asylum-fee", "Asylum, TPS and DACA", "Annual asylum fee", "/tools/annual-asylum-fee", "The day your fee falls due, and where to pay it."),
  s("tps", "Asylum, TPS and DACA", "TPS countries and dates", "/tps"),
  s("daca", "Asylum, TPS and DACA", "DACA renewal", "/daca"),

  s("opt-tracker", "Students and OPT", "OPT tracker", "/opt-tracker"),
  s("opt-employers", "Students and OPT", "OPT and CPT employers", "/opt-employers"),
  t("cap-gap", "Students and OPT", "Cap-gap and OPT days", "/tools/cap-gap-calculator", "How far a pending H-1B carries status and OPT."),
  // A student's next step after OPT is the H-1B draw (the step's links lead there), so the one-offer odds sit here
  // since Dec 14 2026, when TPS and DACA filled Other visas.
  t("lottery-calculator", "Students and OPT", "H-1B lottery odds for one job", "/tools/h1b-lottery-odds-calculator", "An offer's wage level and its chance in the draw."),
];

export const GROUPS: DataGroup[] = [
  "Your case",
  // The steps of the process, in the road's order (src/lib/road.ts).
  ...ROAD_MENU_GROUPS,
  "After the green card",
  "Employers and firms",
  "Breakdowns",
  "Wages",
  "Other visas",
  "Asylum, TPS and DACA",
  "Students and OPT",
];

/** Every calculator, in the order of the steps they serve: the entries the menu files as tools. */
export const CALCULATOR_PAGES: readonly SitePage[] = SECTIONS.filter((x) => x.tool).map(({ href, name }) => ({ href, name }));

/** The Learn menu: reading, then reference, then the site itself. */
export const LEARN_PAGES: readonly SitePage[] = [
  { href: "/how-perm-works", name: "How PERM works, in pictures" },
  { href: "/guides", name: "Guides" },
  { href: "/blog", name: "Blog" },
  { href: "/faq", name: "FAQ" },
  { href: "/perm-case-statuses", name: "What each DOL case status means" },
  { href: "/uscis-case-statuses", name: "What each USCIS case status means" },
  { href: "/glossary", name: "Glossary" },
  { href: "/policy-changes", name: "Policy changes" },
  { href: "/methodology", name: "Methodology" },
  { href: "/editorial-standards", name: "Editorial standards" },
  { href: "/estimate-scorecard", name: "Estimate scorecard" },
  { href: "/about", name: "About" },
  { href: "/changelog", name: "What's new" },
];

/**
 * The page past PERM that holds the rest of the road: what a USCIS update means first, then the I-140, the visa
 * bulletin, the I-485 with its work permit and travel document, the field office and the consulate. Two thirds of the
 * questions people ask each other are about these steps (the demand study, Dec 1 2026), so the header carries it.
 */
// "USCIS and visas" (Dec 2 2026): the steps past PERM are USCIS's and State's, and people waiting on a receipt look for USCIS.
export const AFTER_PERM: SitePage = { href: "/after-perm", name: "USCIS and visas" };

/**
 * The header's top tasks, beside the one search box and the menu (U1, Dec 1 2026): the questions asked most, in the
 * order asked. "Case status" is the short form of the lookup's name in a PERM site's header; the rest are the pages'
 * own names.
 */
export const HEADER_PAGES = {
  caseStatus: { href: "/perm-case-status", name: "Case status" },
  // Then the road's steps in the order a case takes them (Dec 2 2026): the wage request, PERM, what comes after.
  wageRequests: { href: "/pwd-cases", name: "Wage requests" },
  // Has DOL reached my month: the PERM board, where DOL is now and what it decided today.
  backlog: { href: "/perm-queue", name: "PERM backlog" },
  afterPerm: AFTER_PERM,
  // The front door for "does this employer sponsor", the second question asked most: beside the road, so after it.
  employers: { href: "/perm-employers", name: "Employers" },
} as const satisfies Record<string, SitePage>;

/** The attorney app's page: "For professionals" names attorneys, paralegals, HR and employers in one word. */
export const FOR_PROFESSIONALS: SitePage = { href: "/for-attorneys", name: "For professionals" };

/**
 * The road's steps as the menu numbers them: the I-485 and the consulate are one step taken one of two ways, and the
 * card closes the road. Groups beside the road (employers, wages, other visas) carry no number.
 */
export const ROAD_STEP: Readonly<Partial<Record<DataGroup, number>>> = {
  "Wage request": 1,
  Recruitment: 2,
  PERM: 3,
  "I-140": 4,
  "Visa availability": 5,
  "I-485": 6,
  "Consular processing": 6,
  "After the green card": 7,
};

/** The groups of the road, in its order, and the groups beside it, as the menu lays them out. */
export const MENU_ROAD: readonly DataGroup[] = [...ROAD_MENU_GROUPS, "After the green card"];
export const MENU_BESIDE: readonly DataGroup[] = GROUPS.filter((g) => g !== "Your case" && !MENU_ROAD.includes(g));

/** The steps past PERM: their pages sit under the After PERM page in the trail, and the hub lists them. */
export const AFTER_PERM_GROUPS: ReadonlySet<DataGroup> = new Set<DataGroup>(["I-140", "Visa availability", "I-485", "Consular processing", "After the green card"]);

/** The USCIS pages a reader past PERM starts from, filed under "Your case" for the lookup: the hub leads with them. */
export const AFTER_PERM_LOOKUPS: readonly string[] = ["/uscis-case-status", "/uscis-receipt-blocks", "/green-card-timelines"];

/** The foot of the menu: the hubs and the open files. */
export const DATA_MENU_FOOTER: readonly SitePage[] = [
  { href: OVERVIEW.href, name: OVERVIEW.name },
  { href: "/perm-by-the-numbers", name: "PERM by the numbers" },
  { href: CALCULATORS.href, name: `All ${CALCULATOR_PAGES.length} calculators` },
  { href: "/open-data", name: "Open data" },
];

/**
 * How to put the site on a home screen: what people mean by "the PERM Tracker app". It's one of the menu's last rows,
 * two taps from any page; the header bar keeps its top tasks, and the footer has it too.
 */
export const APP_PAGE: SitePage = { href: "/app", name: "PERM Tracker app" };

/** The menu's own last rows: the attorney app's page and the app on a home screen. */
/** Every alert and email in one place (the header's gear from 1280px; the menu at every width). */
export const EMAIL_PREFERENCES: SitePage = { href: "/email-preferences", name: "Email preferences" };

export const MENU_EXTRA: readonly SitePage[] = [FOR_PROFESSIONALS, EMAIL_PREFERENCES, APP_PAGE];

/** Pages named here and nowhere else in the menus. */
const OTHER_PAGES: readonly SitePage[] = [
  ...LISTED_TIME_PAGES,
  { href: "/", name: "Home" },
  { href: OVERVIEW.href, name: OVERVIEW.name },
  { href: CALCULATORS.href, name: CALCULATORS.name },
  FOR_PROFESSIONALS,
  { href: "/for-employers", name: "For employers" },
  { href: "/visa-bulletin/family", name: "Family-sponsored cutoffs" },
  { href: "/uscis-processing-times/i-130", name: "I-130 processing time" },
  // A form page the steps' links name (src/lib/stageLinks.ts): the green card leads to citizenship.
  { href: "/uscis-processing-times/n-400", name: "N-400 processing time" },
  // Form pages that hold USCIS's own reports of one kind of case, linked by /open-data.
  { href: "/uscis-processing-times/i-360", name: "I-360 processing time" },
  { href: "/uscis-processing-times/i-526e", name: "I-526E processing time" },
  { href: "/uscis-processing-times/i-601", name: "I-601 processing time" },
  { href: "/uscis-processing-times/i-914", name: "I-914 processing time" },
  { href: "/uscis-processing-times/i-918", name: "I-918 processing time" },
  { href: "/visa-bulletin/categories", name: "By category" },
  { href: "/press", name: "Press" },
  { href: "/reviews", name: "Reviews" },
  { href: "/compare", name: "PERM trackers compared" },
  { href: "/compare/uscis-apps", name: "USCIS case tracker apps compared" },
  { href: "/open-data", name: "Open data" },
  { href: "/perm-by-the-numbers", name: "PERM by the numbers" },
  AFTER_PERM,
  { href: "/badges", name: "Badges" },
  { href: "/developers", name: "Immigration data API" },
  // Reached from the API's page.
  { href: "/developers/mcp", name: "Immigration MCP server" },
  // Whether the site is running and each source is current: in the footer beside the API's page.
  { href: "/status", name: "Site status" },
  { href: "/extension", name: "PERM Tracker for Chrome" },
  APP_PAGE,
  { href: "/email-preferences", name: "Email preferences" },
  { href: "/contact", name: "Contact" },
  // The corrections log, an article, linked from the footer beside the editorial standards.
  { href: "/changelog/corrections", name: "Corrections" },
  { href: "/privacy", name: "Privacy policy" },
  { href: "/terms", name: "Terms of service" },
  { href: "/api-terms", name: "API terms" },
  { href: "/security", name: "Security" },
  { href: "/accessibility", name: "Accessibility" },
  { href: "/login", name: "Sign in" },
  { href: "/signup", name: "Sign up" },
  { href: "/debarments/settlements", name: "Settlements and suspensions" },
  { href: "/perm-employers/browse", name: "Browse employers A to Z" },
  { href: "/perm-attorneys/browse", name: "Browse law firms A to Z" },
  { href: "/perm-wages/browse", name: "Browse occupations A to Z" },
  { href: "/soc-codes/browse", name: "Browse job titles A to Z" },
  { href: "/uscis-filing-fees", name: "USCIS filing fees" },
  // Reached from the TPS page.
  { href: "/humanitarian-parole", name: "Humanitarian parole" },
  { href: "/refugee-admissions", name: "Refugee admissions" },
  // Reached from the refugee admissions and I-485 pages.
  { href: "/refugee-asylee-green-cards", name: "Refugee and asylee green cards" },
  // Reached from the visa issuances page.
  { href: "/diversity-visa", name: "Diversity visa lottery" },
  { href: "/uscis-form-editions", name: "USCIS form edition dates" },
];

/** Every page's one name, by path. */
export const PAGE_NAMES: ReadonlyMap<string, string> = (() => {
  const names = new Map<string, string>();
  // The header's labels are short forms ("Processing times" in a PERM site's
  // header), so they aren't checked against the pages' full names.
  for (const list of [SECTIONS, CALCULATOR_PAGES, LEARN_PAGES, OTHER_PAGES]) {
    for (const p of list) {
      const had = names.get(p.href);
      if (had !== undefined && had !== p.name) {
        throw new Error(`siteMap: ${p.href} is named both "${had}" and "${p.name}"`);
      }
      names.set(p.href, p.name);
    }
  }
  return names;
})();

/** The name of a page, or null when the map doesn't name it. */
export function pageName(href: string): string | null {
  return PAGE_NAMES.get(normalisePath(href)) ?? null;
}

function normalisePath(pathname: string): string {
  return pathname.split(/[?#]/)[0]!.replace(/\/+$/, "") || "/";
}

let addresses: { at: string; x: DataNavSection }[] | null = null;

/**
 * Every address a section answers to, the longest first: worked out once, on the first ask. A section of a page answers
 * to its older addresses only; the page itself answers to its own entry.
 */
function sectionAddresses() {
  addresses ??= [...SECTIONS, CALCULATORS]
    .flatMap((x) => [...(x.href.includes("#") ? [] : [x.href]), ...(x.paths ?? [])].map((at) => ({ at, x })))
    .sort((a, b) => b.at.length - a.at.length);
  return addresses;
}

/**
 * Which section a URL belongs to, or null off the data surface.
 *
 * LONGEST MATCH WINS: `/tools/i485-queue-position` is in the Green card
 * line group by its own entry. A calculator with no entry of its own (an
 * address under TOOLS_PREFIX) falls under Calculators.
 */
export function sectionForPath(pathname: string): DataNavSection | null {
  const path = normalisePath(pathname);
  const hit = sectionAddresses().find(({ at }) => path === at || path.startsWith(`${at}/`))?.x;
  if (hit) return hit;
  if (path.startsWith(`${TOOLS_PREFIX}/`)) return CALCULATORS;
  return null;
}

/** Whether a path is anywhere on the data surface, the hub included. */
export function isDataPath(pathname: string): boolean {
  const path = normalisePath(pathname);
  return path === OVERVIEW.href || sectionForPath(path) !== null;
}

/**
 * The page a data page sits under in the trail: After PERM for the steps past PERM and the USCIS lookups it leads
 * with, the hub (OVERVIEW) for the rest.
 */
export function hubFor(pathname: string): SitePage {
  const path = normalisePath(pathname);
  const section = sectionForPath(path);
  const past = section !== null && section.group !== "Calculators" && AFTER_PERM_GROUPS.has(section.group);
  const lookup = AFTER_PERM_LOOKUPS.some((h) => path === h || path.startsWith(`${h}/`));
  return past || lookup ? AFTER_PERM : { href: OVERVIEW.href, name: OVERVIEW.name };
}

/**
 * A group's pages as the menus show them: what the step's data says first, then the calculators that work from the
 * reader's own dates, each in the group's own order.
 */
export function groupPages(group: DataGroup): { data: DataNavSection[]; tools: DataNavSection[] } {
  const pages = SECTIONS.filter((s) => s.group === group);
  return { data: pages.filter((p) => !p.tool), tools: pages.filter((p) => p.tool) };
}

/** A group's pages as the header's menu shows them: the group's pages, less those the menu leaves out (`menu: false`). */
export function menuGroupPages(group: DataGroup): { data: DataNavSection[]; tools: DataNavSection[] } {
  const { data, tools } = groupPages(group);
  return { data: data.filter((p) => p.menu !== false), tools: tools.filter((p) => p.menu !== false) };
}

/** The pages listed beside a page as "In this section": its group's pages. */
export function sectionPages(pathname: string): { title: string; pages: readonly SitePage[] } | null {
  const section = sectionForPath(pathname);
  if (!section) return null;
  if (section.group === "Calculators") return { title: "Calculators", pages: CALCULATOR_PAGES };
  return { title: section.group, pages: SECTIONS.filter((x) => x.group === section.group) };
}

/** A footer column: a title and the pages under it, named by PAGE_NAMES. */
export interface FooterColumn {
  title: string;
  pages: readonly SitePage[];
}

const named = (...hrefs: string[]): SitePage[] =>
  hrefs.map((href) => {
    const name = PAGE_NAMES.get(href);
    if (!name) throw new Error(`siteMap: the footer links ${href}, which has no name`);
    return { href, name };
  });

/** The footer's three columns. Every page is reachable from here or a menu. */
export const FOOTER_COLUMNS: readonly FooterColumn[] = [
  {
    // The lookups, then the road's front doors in its order, then the hubs that list every page (crawlers find the
    // whole site from these: the menus render only when opened).
    title: "Cases and data",
    pages: named("/perm-case-status", "/perm-case-alerts", "/case-search", "/pwd-cases", "/perm-queue", "/perm-queue#wait", "/after-perm", "/visa-bulletin", "/perm-employers", "/perm-attorneys", OVERVIEW.href, "/calculators"),
  },
  {
    // The Learn menu, less About (the next column has it), with the corrections log
    // beside the editorial standards. Read from LEARN_PAGES so the two can't drift.
    title: "Learn",
    pages: LEARN_PAGES.filter((p) => p.href !== "/about").flatMap((p) =>
      p.href === "/editorial-standards" ? [p, ...named("/changelog/corrections")] : [p],
    ),
  },
  {
    title: "PERM Tracker",
    pages: named("/about", "/reviews", "/compare", "/for-attorneys", "/for-employers", "/press", "/open-data", "/badges", "/developers", "/status", "/app", "/extension", "/email-preferences", "/contact"),
  },
];

/** The footer's last line. */
export const FOOTER_LEGAL: readonly SitePage[] = named("/privacy", "/terms", "/api-terms", "/security", "/accessibility");

/** What the signed-in app's footer adds beside the legal pages: the public footer is otherwise the same. */
export const APP_FOOTER: readonly SitePage[] = [{ href: "/guides/getting-started", name: "Help" }];
