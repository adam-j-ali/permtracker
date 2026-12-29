/**
 * The one email to accounts made before WHATS_NEW_MADE_BEFORE: what's new since they joined, in one version for
 * someone waiting on their own case and one for someone managing cases, ending with a question answered by reply.
 * convex/whatsNewEmail.ts sends it; src/emails/WhatsNew.tsx draws it.
 */
import type { Side } from "./audience";

/** The first Eastern day whose new accounts don't get it: they joined with all of this in place. */
export const WHATS_NEW_MADE_BEFORE = "2026-12-26";

/** Days between this and the notes that ask much the same question (the day-7 note, its catch-up, the check-in). */
export const WHATS_NEW_CLEAR_DAYS = 7;

/** How old an account must be: past its day-7 note and the days after it. */
export const WHATS_NEW_AFTER_DAYS = 14;

export const WHATS_NEW_SUBJECT = "New since you joined PERM Tracker";

/**
 * One feature, a card in the email: how it looks, what it does and its button. A `screen` is a picture of the real page across
 * the card (public/images/email/whats-new-<screen>.jpg); a `drawing` sits beside the words, on the side it names.
 */
export type WhatsNewLook =
  | { screen: "road" | "next" | "deadlines" | "visas"; alt: string }
  | { drawing: "find" | "month" | "folder" | "bell"; side: "left" | "right"; ground: "lime" | "sand" };

export interface WhatsNewItem {
  look: WhatsNewLook;
  name: string;
  words: string;
  button: string;
  /** A page of this site. */
  path: string;
}

const ROAD: WhatsNewLook = {
  screen: "road",
  alt: "An example case: step 6 of 7, 162 days at the I-485, each step from the wage request to the green card, and a decision likely by March 31, 2027.",
};
const DEADLINES: WhatsNewLook = {
  screen: "deadlines",
  alt: "An example dashboard: the next deadline is in 24 days, then what's due this month and later, each with its day.",
};

/** The first card: where the person left off once they have a case of their own, or how to add one. */
const FIRST: Record<Side, Record<"started" | "new", WhatsNewItem>> = {
  waiting: {
    started: {
      look: ROAD,
      name: "Pick up where you left off",
      words: "Your case now shows every step, how far along you are and when the next one is likely.",
      button: "Open my case",
      path: "/dashboard",
    },
    new: {
      look: ROAD,
      name: "See your whole road",
      words: "Add your case once and see every step, how far along you are and when the next one is likely.",
      button: "Add my case",
      path: "/dashboard",
    },
  },
  managing: {
    started: {
      look: DEADLINES,
      name: "Pick up where you left off",
      words: "Your dashboard opens on the next deadline across every case, with the rest in order behind it.",
      button: "Open my dashboard",
      path: "/dashboard",
    },
    new: {
      look: DEADLINES,
      name: "Put every deadline in one place",
      words: "Add your cases, or bring in your spreadsheet, and we work out each deadline and email you before it.",
      button: "Add my cases",
      path: "/cases?open=import",
    },
  },
};

const REST: Record<Side, readonly WhatsNewItem[]> = {
  waiting: [
    {
      look: { drawing: "find", side: "right", ground: "lime" },
      name: "Check your USCIS receipt",
      words: "See the last status we have, and get an email when it changes.",
      button: "Check my receipt",
      path: "/uscis-case-status",
    },
    {
      look: { screen: "next", alt: "From the site: after \u201cInterview Was Scheduled\u201d, cases most often next show \u201cCase Approved\u201d, 38 in 100." },
      name: "See what usually comes next",
      words: "Pick the status you're on to see what cases showed after it, and how long that took.",
      button: "See what comes next",
      path: "/uscis-case-statuses",
    },
    {
      look: { drawing: "month", side: "left", ground: "sand" },
      name: "When will USCIS decide?",
      words: "Pick your form and the day you filed to see how long people like you are waiting.",
      button: "Find my date",
      path: "/tools/uscis-case-inquiry",
    },
  ],
  managing: [
    {
      look: { drawing: "folder", side: "right", ground: "lime" },
      name: "Share a case with your client",
      words: "They see the same dates in their own account, read-only, so there's no need to call and ask.",
      button: "Share a case",
      path: "/cases",
    },
    {
      look: { screen: "visas", alt: "An example H-1B case: when the extension can be filed, when the stay ends and when the six years end." },
      name: "Track H-1B and H-2 cases too",
      words: "They sit beside your PERM cases, with every deadline on your calendar and an email before it.",
      button: "Add a work visa case",
      path: "/cases",
    },
    {
      look: { drawing: "bell", side: "left", ground: "sand" },
      name: "Hear when a case moves",
      words: "Add a client's USCIS receipt and we'll email you when its status changes.",
      button: "Add a receipt",
      path: "/cases",
    },
  ],
};

export const whatsNewItems = (side: Side, started: boolean): readonly WhatsNewItem[] => [FIRST[side][started ? "started" : "new"], ...REST[side]];

export const WHATS_NEW_QUESTION: Record<Side, string> = {
  waiting: "What would help you most right now? Reply and tell us. We read every answer.",
  managing: "What would save you the most time? Reply and tell us. We read every answer.",
};

export const WHATS_NEW_LEAD = "A lot has been added since you signed up. Here are four places to start.";

/** The plain-text copy. */
export function whatsNewText(side: Side, name: string, started: boolean, baseUrl: string): string[] {
  return [
    `Hi ${name},`,
    "",
    WHATS_NEW_LEAD,
    "",
    ...whatsNewItems(side, started).flatMap((i) => [i.name, i.words, `${i.button}: ${baseUrl}${i.path}`, ""]),
    WHATS_NEW_QUESTION[side],
    "",
    "Best regards,",
    "The PERM Tracker team",
  ];
}
