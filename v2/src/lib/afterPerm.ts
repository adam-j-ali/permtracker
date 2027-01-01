import { SECTIONS, type DataGroup, type DataNavSection } from "@/lib/siteMap";

/**
 * The After PERM page's content: what a USCIS update means first, then each step past PERM with its pages. The steps
 * and their pages come from the site map's groups (lib/siteMap.ts), so a page added to a step's group joins the hub by
 * itself; afterPerm.test.ts holds every page to a line saying what it shows.
 */

/** The pages that answer "what does my update mean", in the order they're asked about. */
export const UPDATE_PAGES: readonly { href: string; title: string; line: string }[] = [
  {
    href: "/uscis-account-reader",
    title: "A silent update, or a code like FTA0",
    line: "What your account's updates and codes mean.",
  },
  {
    href: "/uscis-receipt-blocks",
    title: "Cases filed near yours",
    line: "How the cases around yours are moving.",
  },
  {
    href: "/uscis-case-statuses",
    title: "What a status means",
    line: "Ten kinds, each with what to do next.",
  },
  {
    href: "/green-card-timelines",
    title: "How long each step took others",
    line: "Each step's days, as people report them.",
  },
];

export interface AfterPermStep {
  /** The anchor the road picture links to. */
  id: string;
  /** The step's number on the road (the menu's numbers). */
  n: number;
  /** The site map's group that holds the step's pages. */
  group: DataGroup;
  /** The step's name on the page. */
  name: string;
  /** Where the step happens, for the fork: the I-485 inside the US, the consulate abroad. */
  where?: string;
  /** What happens at the step, in a sentence. */
  lede: string;
  /** The same in a few words, on the road picture. */
  short: string;
}

export const AFTER_PERM_STEPS: readonly AfterPermStep[] = [
  {
    id: "i140",
    n: 4,
    group: "I-140",
    name: "The I-140",
    lede: "Your employer files the I-140 with USCIS while the PERM certification is still valid.",
    short: "Your employer files it with USCIS.",
  },
  {
    id: "visa-bulletin",
    n: 5,
    group: "Visa availability",
    name: "The visa bulletin",
    lede: "Your priority date is the day your PERM was filed. You wait until the bulletin reaches it.",
    short: "You wait for your priority date.",
  },
  {
    id: "i485",
    n: 6,
    group: "I-485",
    name: "The I-485",
    where: "Inside the US",
    lede: "The I-485 asks USCIS for the green card. A work permit and a travel document can come while it waits.",
    short: "You apply from inside the US.",
  },
  {
    id: "consulate",
    n: 6,
    group: "Consular processing",
    name: "Consular processing",
    where: "Abroad",
    lede: "Abroad, the National Visa Center and a consulate take the place of the I-485.",
    short: "You apply from abroad.",
  },
  {
    id: "green-card",
    n: 7,
    group: "After the green card",
    name: "The green card",
    lede: "The card comes in the mail. Then come the dates for removing conditions and for citizenship.",
    short: "The card, then citizenship.",
  },
];

/** What each data page past PERM shows, in a line. A calculator says it in the site map (`does`). */
export const PAGE_LINES: Readonly<Record<string, string>> = {
  "/uscis-silent-updates": "How often silent updates and codes come, and what came after them.",
  "/uscis-processing-times": "How long USCIS took to decide each form last quarter.",
  "/i140-awaiting-visa": "Approved petitions waiting for a visa number, by category and country.",
  "/eb-1-green-card": "EB-1A, EB-1B and EB-1C: posted times, approvals and the EB-1 line.",
  "/niw-processing-time": "USCIS's posted time for an NIW petition, with premium processing's and people's own.",
  "/tools/i140-trends": "Petitions received, approved and denied, by quarter.",
  "/uscis-rfe-rates": "How often USCIS asked work visa petitions for more evidence.",
  "/visa-bulletin": "This month's cutoffs, and what each earlier bulletin did.",
  "/uscis-service-centers": "Which center has your case, and each center's posted times.",
  "/i485-by-field-office": "Employment-based I-485s received, approved and pending at each field office.",
  "/uscis-processing-times/i-485": "USCIS's typical months for the I-485.",
  "/uscis-processing-times/i-765": "The work permit's typical months at USCIS.",
  "/uscis-processing-times/i-131": "The travel document's typical months at USCIS.",
  "/uscis-first-in-first-out": "Of everyone filed in your month and still waiting, how many were just approved.",
  "/uscis-decisions": "What USCIS approved, denied or asked for evidence on each day, on the receipts we check.",
  "/nvc-processing-times": "How far behind the National Visa Center is this week, and when it should reach your day.",
  "/nvc-waiting-list": "Immigrant visa applicants waiting at the National Visa Center.",
  "/visa-issuances": "Immigrant visas issued each month, by category, country and consulate.",
  "/consular-posts": "Where each consulate stands: the month it's scheduling, and what it issued.",
  "/visa-wait-times": "How long until the next visa interview at each consulate, for work visas, students and visitors.",
  "/ceac-visa-status": "What Refused, Ready and the rest mean, and what to do about each.",
  "/221g-administrative-processing": "How long a 221(g) takes, what Refused means while it's open, and what to do.",
  "/visa-refusals": "Why consular officers refuse visas, ground by ground, each year.",
};

/** A step's pages, less those the update section leads with: data pages first, then the calculators. */
export function stepPages(group: DataGroup): DataNavSection[] {
  const lead = new Set(UPDATE_PAGES.map((p) => p.href));
  const pages = SECTIONS.filter((s) => s.group === group && !lead.has(s.href));
  return [...pages.filter((p) => !p.tool), ...pages.filter((p) => p.tool)];
}

/** The line a page shows under its name on the hub. */
export function pageLine(page: DataNavSection): string | null {
  return page.does ?? PAGE_LINES[page.href] ?? null;
}
