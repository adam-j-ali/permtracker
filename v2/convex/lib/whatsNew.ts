/**
 * The one email to accounts made before WHATS_NEW_MADE_BEFORE: what's new since they joined, in one version for
 * someone waiting on their own case and one for someone managing cases, ending with a question answered by reply.
 * convex/whatsNewEmail.ts sends it; src/emails/WhatsNew.tsx draws it.
 */
import type { Side } from "./audience";
import { NOTIFICATION_SETTINGS_PATH } from "./mailKinds";

/** The first Eastern day whose new accounts don't get it: they joined with all of this in place. */
export const WHATS_NEW_MADE_BEFORE = "2026-12-26";

/** Days between this and the notes that ask much the same question (the day-7 note, its catch-up, the check-in). */
export const WHATS_NEW_CLEAR_DAYS = 7;

/** How old an account must be: past its day-7 note and the days after it. */
export const WHATS_NEW_AFTER_DAYS = 14;

export const WHATS_NEW_SUBJECT = "New since you joined PERM Tracker";

/** Where the email starts: the person's own case or cases, one real screen (public/images/email/whats-new-<screen>.png) and the one button. */
export interface WhatsNewStart {
  title: string;
  words: string;
  screen: "road" | "deadlines";
  /** What the screen shows, for a reader who can't see it. */
  alt: string;
  button: string;
  /** A page of this site. */
  path: string;
}
/** One more thing that's new, a row with a small drawing (public/images/email/<drawing>.png); its name is the link. */
export interface WhatsNewItem {
  drawing: "find" | "signpost" | "month" | "folder" | "date" | "bell";
  name: string;
  words: string;
  path: string;
}

const ROAD = {
  screen: "road",
  alt: "An example case at step 6 of 7, the I-485, with a decision likely by March 31, 2027.",
  path: "/dashboard",
} as const;
const DEADLINES = {
  screen: "deadlines",
  alt: "An example dashboard: one deadline this month, in 24 days, and four later.",
} as const;

/** By side, and by whether they have a case of their own. */
export const WHATS_NEW_START: Record<Side, Record<"started" | "new", WhatsNewStart>> = {
  waiting: {
    started: { ...ROAD, title: "Pick up where you left off", words: "Your case now shows every step, where you are and when the next one is likely.", button: "Open my case" },
    new: { ...ROAD, title: "See every step of your case", words: "Add your case once and see every step, where you are and when the next one is likely.", button: "Add my case" },
  },
  managing: {
    started: { ...DEADLINES, title: "Pick up where you left off", words: "Your dashboard opens on the next deadline across every case.", button: "Open my dashboard", path: "/dashboard" },
    new: { ...DEADLINES, title: "Every deadline in one place", words: "Add your cases or bring in your spreadsheet, and we email you before each deadline.", button: "Add my cases", path: "/cases?open=import" },
  },
};

export const WHATS_NEW: Record<Side, readonly WhatsNewItem[]> = {
  waiting: [
    { drawing: "find", name: "Check your USCIS receipt", words: "Get an email when its status changes.", path: "/uscis-case-status" },
    { drawing: "signpost", name: "See what usually comes next", words: "What other cases showed after the status you're on.", path: "/uscis-case-statuses" },
    { drawing: "month", name: "See when USCIS may decide", words: "Pick your form and the day you filed.", path: "/tools/uscis-case-inquiry" },
  ],
  managing: [
    { drawing: "folder", name: "Share a case with your client", words: "They see the same dates in their own account.", path: "/cases" },
    { drawing: "date", name: "Track H-1B and H-2 cases", words: "Their deadlines sit beside your PERM ones.", path: "/cases" },
    { drawing: "bell", name: "Hear when a client's case moves", words: "Turn on case emails and we'll write when DOL or USCIS changes one.", path: NOTIFICATION_SETTINGS_PATH },
  ],
};

export const WHATS_NEW_MORE = "Also new";

export const WHATS_NEW_QUESTION: Record<Side, string> = {
  waiting: "What would help you most right now? Reply and tell us. We read every answer.",
  managing: "What would save you the most time? Reply and tell us. We read every answer.",
};

/** The plain-text copy. */
export function whatsNewText(side: Side, name: string, started: boolean, baseUrl: string): string[] {
  const start = WHATS_NEW_START[side][started ? "started" : "new"];
  return [
    `Hi ${name},`,
    "",
    start.title,
    start.words,
    `${start.button}: ${baseUrl}${start.path}`,
    "",
    WHATS_NEW_MORE,
    ...WHATS_NEW[side].flatMap((i) => [`- ${i.name}. ${i.words} ${baseUrl}${i.path}`]),
    "",
    WHATS_NEW_QUESTION[side],
    "",
    "Best regards,",
    "The PERM Tracker team",
  ];
}
