/**
 * The I-485s USCIS's monthly report counts under refugee, asylum and the Cuban Adjustment Act (getUscisMonthly), month
 * by month: what was approved, how that compares with the year before the first pause, and how many wait. Pure.
 */
import { formatInt } from "@/lib/format";
import { everyMonth, type MonthlyLine, type MonthlyPoint, type UscisMonthly } from "@/lib/uscisMonthly";
import { monthYear } from "@convex/lib/months";

/** USCIS's own word for each basis, and how the page says it. */
export const HUMANITARIAN_BASES = [
  { basis: "Refugee", name: "Refugees", nouns: "refugee green cards" },
  { basis: "Asylum", name: "People granted asylum", nouns: "green cards for people granted asylum" },
  { basis: "Cuban", name: "Cubans", nouns: "green cards under the Cuban Adjustment Act" },
] as const;

/** The twelve months before the first pause (March 21, 2025): what "before" means on the page. */
export const BEFORE_PAUSE = { from: "2024-03", to: "2025-02" } as const;

export interface HumanitarianGroup {
  name: string;
  nouns: string;
  /** Oldest first; a month USCIS doesn't list is null. */
  months: { month: string; point: MonthlyPoint | null }[];
  now: MonthlyPoint;
  /** Approved in an average month of the year before the first pause; null when a month of it is missing. */
  before: number | null;
}

function averageApproved(line: MonthlyLine): number | null {
  const year = line.points.filter((p) => p.month >= BEFORE_PAUSE.from && p.month <= BEFORE_PAUSE.to && p.approved !== null);
  return year.length === 12 ? Math.round(year.reduce((s, p) => s + p.approved!, 0) / 12) : null;
}

/** The three groups at the report's newest month; null unless all three are in it. */
export function humanitarianGroups(doc: UscisMonthly | null): { newest: string; groups: HumanitarianGroup[] } | null {
  const newest = doc?.newest;
  if (!doc || !newest) return null;
  const groups = HUMANITARIAN_BASES.flatMap(({ basis, name, nouns }) => {
    const line = doc.lines.find((l) => l.form === "I-485" && l.basis === basis);
    const now = line?.points.find((p) => p.month === newest);
    return line && now && now.approved !== null ? [{ name, nouns, months: everyMonth(doc, line), now, before: averageApproved(line) }] : [];
  });
  return groups.length === HUMANITARIAN_BASES.length ? { newest, groups } : null;
}

/** The three groups added up, month by month; a month any of them lacks is left out. */
export function waitingTogether(groups: readonly HumanitarianGroup[]): { date: string; value: number }[] {
  return groups[0]!.months.flatMap(({ month }, i) => {
    const each = groups.map((g) => g.months[i]?.point?.pending ?? null);
    return each.every((n) => n !== null) ? [{ date: `${month}-01`, value: each.reduce((a, b) => a + b, 0) }] : [];
  });
}

/** Approved now against an average month before, as "down 99%"; null when it can't be said. */
export function changeWords(group: Pick<HumanitarianGroup, "now" | "before">): string | null {
  if (!group.before || group.now.approved === null) return null;
  const change = Math.round((group.now.approved / group.before - 1) * 100);
  return change === 0 ? "the same" : `${change < 0 ? "down" : "up"} ${Math.abs(change)}%`;
}

/** The page's first sentence. */
export function humanitarianAnswer(read: { newest: string; groups: HumanitarianGroup[] } | null): string {
  if (!read) return "How many green cards USCIS approves each month for refugees, people granted asylum and Cubans, and how many wait.";
  const [refugee, asylum, cuban] = read.groups;
  const n = (g: HumanitarianGroup | undefined) => formatInt(g?.now.approved ?? 0);
  return `In ${monthYear(read.newest)}, USCIS approved ${n(refugee)} refugee green cards, ${n(asylum)} for people granted asylum and ${n(cuban)} for Cubans.`;
}

/** What changed, newest first, each with the page that says so. Read again when the court rules (January 8, 2027). */
export const HUMANITARIAN_DATES: readonly { day: string; what: string; source: string; sourceName: string }[] = [
  {
    day: "2026-12-23",
    what: "A federal judge in Boston paused the plan to deport Somali refugees without green cards, through January 8, 2027.",
    source: "https://www.cbsnews.com/news/judge-somali-refugees-trump-administration-deportations/",
    sourceName: "CBS News",
  },
  {
    day: "2026-12-18",
    what: "The State Department said Somali refugees who don't have a green card can be deported. It counts about 4,400.",
    source: "https://www.pbs.org/newshour/politics/somali-refugees-without-permanent-residence-can-be-deported-rubio-determines",
    sourceName: "PBS News",
  },
  {
    day: "2026-08-24",
    what: "A second federal court, in California, barred the two country memos and ordered pending cases decided as normal. USCIS says it follows that order too.",
    source: "https://www.uscis.gov/newsroom/alerts/recent-court-order-on-hold-policies",
    sourceName: "USCIS",
  },
  {
    day: "2026-06-05",
    what: "A federal court in Rhode Island ended the freeze on people from the listed countries. USCIS says it follows the order across the agency.",
    source: "https://www.uscis.gov/newsroom/alerts/court-order-on-hold-policies",
    sourceName: "USCIS",
  },
  {
    day: "2025-12-02",
    what: "USCIS stopped deciding cases for people from 19 countries, Cuba among them, and added more countries on January 1, 2026.",
    source: "https://www.uscis.gov/sites/default/files/document/policy-alerts/PM-602-0192-PendingApplicationsHighRiskCountries-20251202.pdf",
    sourceName: "USCIS memo PM-602-0192",
  },
  {
    day: "2025-11-21",
    what: "USCIS put a hold on the I-485s of refugees admitted from January 20, 2021 to February 20, 2025, until its director lifts it.",
    source: "https://immpolicytracking.org/policies/uscis-orders-review-of-all-refugees-admitted-under-biden-administration/",
    sourceName: "Immigration Policy Tracking Project",
  },
  {
    day: "2025-03-21",
    what: "USCIS paused I-485s for refugees and people granted asylum. The pause ended April 10, 2025.",
    source: "https://immpolicytracking.org/policies/reported-uscis-pauses-green-card-processing-for-refugees-and-asylees/",
    sourceName: "Immigration Policy Tracking Project",
  },
];

/** The page's questions. */
export const HUMANITARIAN_FAQS = [
  {
    q: "Does a refugee have to apply for a green card?",
    a: "Yes. A refugee must apply on Form I-485 after a year in the United States (8 CFR 209.1, and USCIS's page for refugees).",
  },
  {
    q: "When can someone granted asylum apply?",
    a: "Once asylum is granted. USCIS can approve it only after a year in the United States since the grant, and says an application sent sooner can take longer.",
  },
  {
    q: "When can a Cuban apply under the Cuban Adjustment Act?",
    a: "After a year in the United States, if an officer inspected and admitted or paroled them.",
  },
  {
    q: "Are refugee green cards still on hold?",
    a: "For refugees admitted from January 20, 2021 to February 20, 2025, a USCIS memo of November 21, 2025 holds the case until the director lifts it. A lawsuit over that memo was argued in federal court in Massachusetts on November 20, 2026.",
  },
  {
    q: "Can I see which kind my own I-485 is?",
    a: "It's on your receipt notice, in the section that says what the case is based on. USCIS's online status doesn't show it.",
  },
] as const;
