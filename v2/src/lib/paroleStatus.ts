/**
 * Where each humanitarian parole program stands, each line with the official page it's on and that page's day. One
 * list: the page's table, its questions and its source list all read it. Read it again before changing a status.
 */

import { longDate } from "@convex/lib/months";
import { PAROLE_TRAVEL_ANSWER, PAROLE_TRAVEL_QUESTION } from "@/lib/paroleTravel";
import type { CaseStatusTint, StatusTone } from "@/lib/statusTone";

export const PAROLE_READ_DAY = "2026-12-29";
export const PAROLE_READ = longDate(PAROLE_READ_DAY)!;

export interface ParoleSource {
  label: string;
  href: string;
}

const USCIS = "https://www.uscis.gov";
const FR = "https://www.federalregister.gov/documents";

export const PAROLE_SOURCES = {
  i134a: { label: "USCIS alert on Form I-134A, January 28, 2025", href: `${USCIS}/newsroom/alerts/update-on-form-i-134a` },
  chnv: { label: "Federal Register, March 25, 2025", href: `${FR}/2025/03/25/2025-05128/termination-of-parole-processes-for-cubans-haitians-nicaraguans-and-venezuelans` },
  chnvCourt: {
    label: "USCIS on the Supreme Court's May 30, 2025 order",
    href: `${USCIS}/newsroom/alerts/litigation-related-update-supreme-court-stay-of-chnv-preliminary-injunction`,
  },
  frp: {
    label: "Federal Register, December 11, 2026",
    href: `${FR}/2026/12/11/2026-25224/termination-of-family-reunification-parole-processes-for-colombians-cubans-ecuadorians-guatemalans`,
  },
  i131: { label: "USCIS's Form I-131 page, reviewed December 21, 2026", href: `${USCIS}/i-131` },
  parole: { label: "USCIS's humanitarian parole page, reviewed October 5, 2026", href: `${USCIS}/humanitarian/humanitarian_parole` },
} satisfies Record<string, ParoleSource>;

export interface ParoleProgram {
  /** The part of the page the list at its top opens. */
  id: string;
  /** Where the program stands now, in a word, for the list at the page's top. */
  state: { word: string; tone: StatusTone };
  name: string;
  /** Who it was or is for. */
  who: string;
  /** New requests, then people already paroled: a few words each, coloured by what they mean for the reader. */
  newRequests: { text: string; tint: CaseStatusTint };
  already: { text: string; tint: CaseStatusTint };
  sources: readonly ParoleSource[];
}

const S = PAROLE_SOURCES;

export const PAROLE_PROGRAMS: readonly ParoleProgram[] = [
  {
    id: "chnv",
    name: "CHNV parole",
    state: { word: "Ended", tone: "bad" },
    who: "Cubans, Haitians, Nicaraguans and Venezuelans with a U.S. supporter.",
    newRequests: { text: "Ended", tint: "bad" },
    already: { text: "Ended April 24, 2025, unless DHS decided otherwise for you", tint: "bad" },
    sources: [S.chnv, S.chnvCourt],
  },
  {
    id: "family-reunification",
    name: "Family reunification parole",
    state: { word: "Ended", tone: "bad" },
    who: "Relatives of an approved I-130 from Colombia, Cuba, Ecuador, El Salvador, Guatemala, Haiti and Honduras.",
    newRequests: { text: "Ended", tint: "bad" },
    already: { text: "60 days from a new notice, unless an I-485 was in by December 11, 2026", tint: "bad" },
    sources: [S.frp],
  },
  {
    id: "uniting-for-ukraine",
    name: "Uniting for Ukraine",
    state: { word: "New requests paused", tone: "warn" },
    who: "Ukrainians and their immediate family.",
    newRequests: { text: "Paused: no new I-134A", tint: "wait" },
    already: { text: "Re-parole on Form I-131", tint: "good" },
    sources: [S.i134a, S.i131],
  },
  {
    id: "afghans",
    name: "Afghans paroled after July 31, 2021",
    state: { word: "Re-parole open", tone: "good" },
    who: "Afghans already in the United States.",
    newRequests: { text: "See case-by-case parole", tint: "flat" },
    already: { text: "Re-parole on Form I-131", tint: "good" },
    sources: [S.i131],
  },
  {
    id: "case-by-case",
    name: "Case-by-case parole",
    state: { word: "Open", tone: "good" },
    who: "Anyone outside the United States with an urgent humanitarian reason or a significant public benefit.",
    newRequests: { text: "Taken on Form I-131 with a supporter's I-134", tint: "good" },
    already: { text: "Re-parole on Form I-131", tint: "good" },
    sources: [S.parole],
  },
];

/** The deadline that ends family reunification parole: 60 days from the date of each person's own notice. */
export const FRP_NOTICE_DAYS = 60;

/** Where the programs stand, in the page's first sentence. */
export const PAROLE_ANSWER = "Most humanitarian parole programs are ended or paused. USCIS still takes case-by-case and some re-parole requests on Form I-131.";

/** The page's questions. */
export const PAROLE_FAQS = [
  {
    q: "Is humanitarian parole still open?",
    a: `Case-by-case requests are: USCIS's parole page describes filing Form I-131 with a supporter's Form I-134 for someone outside the United States. The CHNV and family reunification programs have ended, and new I-134A supporter requests are paused (${PAROLE_READ}).`,
  },
  {
    q: "Can I still apply to sponsor someone under Uniting for Ukraine?",
    a: "Not with a new request. USCIS paused Form I-134A on January 28, 2025 until it reviews all categorical parole processes. Ukrainians already paroled can ask for re-parole on Form I-131, which USCIS lists on its I-131 page.",
  },
  {
    q: "Is the CHNV parole program over?",
    a: "Yes. DHS ended it on March 25, 2025, and the Supreme Court let the termination go ahead on May 30, 2025. USCIS takes no new CHNV requests.",
  },
  {
    q: "What happened to family reunification parole?",
    a: `DHS ended it again on December 11, 2026. Each person still in an initial period of parole gets a new notice, and parole ends ${FRP_NOTICE_DAYS} days after its date. If USCIS had received your I-485 by December 11, 2026, DHS says it won't end your parole under these programs.`,
  },
  {
    q: "How do I extend my parole?",
    a: "By asking for re-parole on Form I-131 while you're in the United States. USCIS's I-131 page says the agency that first paroled you usually decides the request, and for Ukrainians it asks you to file no earlier than 180 days before your parole ends.",
  },
  {
    q: "Can a parolee get a work permit?",
    a: "USCIS may give a parolee temporary work permission: file Form I-765 after you arrive, or as your program's rules say.",
  },
  { q: PAROLE_TRAVEL_QUESTION, a: PAROLE_TRAVEL_ANSWER },
];
