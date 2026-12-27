import { reminderDaysInWords } from "@convex/lib/userDefaults";

/**
 * What the deadline calculator promises a visitor who saves its dates, whichever case they are. A client's case is
 * reminded of every deadline; a person's own is reminded of its recruitment only once ownRecruitmentRemindersOpen
 * (convex/lib/switchedDeadlines.ts), so until then each sentence says where that case shows its days.
 */
interface SavedCaseReminders {
  /** Under the dates, beside the button that saves them. */
  offer: string;
  /** The answer to "Can I get reminders before each deadline?", before what the calendar file does. */
  answer: string;
  /** The closing band: its first line, and what the app does when a date moves. */
  gist: string;
  moved: string;
}

const EACH = `${reminderDaysInWords()} before each deadline, by email and in the app`;

export function savedCaseReminders(ownCaseToo: boolean): SavedCaseReminders {
  return ownCaseToo
    ? {
        offer: `Reminders ${EACH}.`,
        answer: `Save the dates as a case in PERM Tracker. It's free, whether the case is your own or a client's, and it reminds you ${EACH}, and you can add more days in Settings.`,
        gist: "Move one date and PERM Tracker recalculates the rest and warns you.",
        moved: "PERM Tracker recalculates the whole chain when anything changes and warns you before each deadline.",
      }
    : {
        offer: `Every day on the case, your calendar and your timeline. If it's a client's case, reminders ${EACH} too.`,
        answer: `Save the dates as a case in PERM Tracker. It's free. If it's a client's case, it reminds you ${EACH}, and you can add more days in Settings. If it's your own, every day shows on the case, your calendar and your timeline.`,
        gist: "Move one date and PERM Tracker recalculates the rest.",
        moved: "PERM Tracker recalculates the whole chain when anything changes, and on a client's case it warns you before each deadline.",
      };
}
