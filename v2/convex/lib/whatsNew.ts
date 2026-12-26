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

export interface WhatsNewItem {
  name: string;
  words: string;
  /** A page of this site. */
  path: string;
}

export const WHATS_NEW: Record<Side, { items: readonly WhatsNewItem[]; question: string }> = {
  waiting: {
    items: [
      {
        name: "Your USCIS receipt.",
        words: "Type it in to see the last status we have, and get an email when it changes:",
        path: "/uscis-case-status",
      },
      {
        name: "What comes next.",
        words: "For the status you're on, see what cases like yours showed next and how long that took:",
        path: "/uscis-case-statuses",
      },
      {
        name: "Your whole road.",
        words: "Save your case once and see every step from the PERM to the green card in one place, your family's cases too:",
        path: "/dashboard",
      },
    ],
    question: "What would help you most right now? Reply and tell us. We read every answer.",
  },
  managing: {
    items: [
      {
        name: "H-1B and H-2 cases.",
        words: "They have their own pages now, beside your PERM cases, with every deadline on your calendar and a reminder email before it:",
        path: "/cases",
      },
      {
        name: "Sharing a case with your client.",
        words: "Invite them and they see the same dates in their own account, read-only:",
        path: "/for-attorneys",
      },
      {
        name: "Your clients' USCIS receipts.",
        words: "Add one to a case and we'll tell you when its status changes:",
        path: "/cases",
      },
    ],
    question: "What would save you the most time? Reply and tell us. We read every answer.",
  },
};

export const WHATS_NEW_LEAD = "PERM Tracker does a lot more than when you signed up. A few things worth a look:";

/** The plain-text copy. */
export function whatsNewText(side: Side, name: string, baseUrl: string): string[] {
  const { items, question } = WHATS_NEW[side];
  return [
    `Hi ${name},`,
    "",
    WHATS_NEW_LEAD,
    "",
    ...items.flatMap((i) => [`${i.name} ${i.words} ${baseUrl}${i.path}`, ""]),
    question,
    "",
    "Best regards,",
    "The PERM Tracker team",
  ];
}
