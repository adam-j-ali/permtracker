/**
 * "How long does an O-1 visa take?" The petition is Form I-129, and USCIS posts one time for its O category ("O -
 * Extraordinary ability", O-1 and O-2 together): the time within which it finished 80% of the O petitions it decided
 * over the past six months. Premium processing's time is USCIS's own rule, from its premium processing page.
 *
 * Plain module: the row and its words. The opening line and the questions are worded from the figures by
 * src/lib/postedTimePage.ts, the same words for every posted-time page.
 */

import type { OfficeTimes } from "@/lib/postedOffices";
import { postedFaqs, postedLead, type PostedFaq, type PostedSubject, type PremiumRule } from "@/lib/postedTimePage";

/** The O petitions' row in `uscis_posted_times`. */
export const O_POSTED = { form: "I-129", subtype: "137-O" } as const;

/**
 * USCIS's premium processing page lists O-1 and O-2 petitions under Form I-129's "adjudicative action to be taken
 * within 15 business days" (read Dec 9 2026; USCIS's own date on the page, Nov 10 2026). The clock starts when USCIS
 * receives Form I-907, and a request for evidence stops it; a new one starts when USCIS receives the answer.
 */
export const O_PREMIUM = {
  businessDays: 15,
  quote: "adjudicative action to be taken within 15 business days",
  lists: "O-1 and O-2 petitions on Form I-129",
  forOne: "an O-1 or O-2 petition",
  source: {
    name: "How Do I Request Premium Processing?",
    href: "https://www.uscis.gov/forms/all-forms/how-do-i-request-premium-processing",
    updated: "2026-11-10",
    read: "2026-12-09",
  },
} as const satisfies PremiumRule;

/** The O-1 page's row and its words. */
export const O1: PostedSubject = {
  posted: O_POSTED,
  premium: O_PREMIUM,
  plural: "O petitions",
  one: "an O petition",
  printsOne: "O petitions, O-1 and O-2 together",
  leadOne: "an O-1 petition",
  leadPlural: "O-1 petitions",
  ask: {
    howLong: "How long does an O-1 petition take at USCIS?",
    premium: "How long does O-1 premium processing take?",
    trend: "Is the O-1 processing time going up or down?",
    inquiry: "When can I ask USCIS about my O-1 petition?",
    offices: "Does each service center post its own O-1 time?",
  },
  howLongAfter: "It posts one time for O-1 and O-2 petitions together.",
};

/** The opening line under the heading: the posted time with its date, then premium processing. 25 words at most. */
export const o1Lead = (times: OfficeTimes | null): string => postedLead(times, O1);

/** The questions the figures answer, each answer worded from them. Premium processing's is always there. */
export const o1Faqs = (times: OfficeTimes | null): PostedFaq[] => postedFaqs(times, O1);
