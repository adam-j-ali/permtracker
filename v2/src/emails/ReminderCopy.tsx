/**
 * A case's deadline reminders for the second person who confirmed them (convex/reminderRecipients.ts): the same rows
 * the owner's daily email shows, for this one case, a line saying the reader confirmed them, when it was checked
 * (Eastern) and a one-click stop that pairs with the email's List-Unsubscribe header. It names nobody: the
 * invitation said who asked, and the Privacy Policy says these name the employer, the job title and the deadlines.
 *
 * The second person has no account, so there's no link into the app and no settings link: the stop link is the way
 * out. Nothing of the case beyond the employer, the job title and the deadlines is shown.
 */
import { DeadlineList, EmailLayout, Small, URGENCY_TINT } from "./components";
import { deadlineDigestWords } from "../../convex/lib/deadlineDigestWords";
import type { CopyItem } from "../../convex/lib/reminderRecipients";
import { termNotes } from "../lib/emailTerms";

export interface ReminderCopyProps {
  /** "Robotics Engineer at ACME Robotics", or "a PERM case" (convex/lib/reminderRecipients.ts, `safeCaseLine`). */
  caseLine: string;
  /** The case's reminders due today, most urgent first. */
  items: CopyItem[];
  /** "November 20, 2026, 9:00 AM ET". */
  checkedAt: string;
  /** The one-click stop page for this recipient. */
  stopUrl: string;
}

export function ReminderCopy({ caseLine, items, checkedAt, stopUrl }: ReminderCopyProps) {
  const words = deadlineDigestWords(items.length, items.filter((i) => i.urgency === "overdue").length);
  return (
    <EmailLayout
      previewText={words.preview}
      hero={{ title: words.headline, line: caseLine, tint: items[0] ? URGENCY_TINT[items[0].urgency] : "blue" }}
      hideSettingsLink
      stopLink={{ href: stopUrl, label: "Stop these reminders" }}
      footerText="You get these because you confirmed this case’s deadline reminders on PERM Tracker."
    >
      <DeadlineList items={items} />
      <Small>{`You confirmed these reminders. Checked ${checkedAt}.`}</Small>
      {termNotes(items.map((i) => i.deadlineType)).map((note) => (
        <Small key={note}>{note}</Small>
      ))}
    </EmailLayout>
  );
}

ReminderCopy.PreviewProps = {
  caseLine: "Robotics Engineer at ACME Robotics",
  checkedAt: "November 20, 2026, 9:00 AM ET",
  stopUrl: "https://permtracker.app/case-alert/reminders/stop?token=preview&r=preview&u=preview",
  items: [
    { deadlineType: "ETA 9089 filing window closes", deadlineDate: "2026-11-19", daysUntil: -1, urgency: "overdue" },
    { deadlineType: "PWD expiration", deadlineDate: "2026-11-27", daysUntil: 7, urgency: "urgent" },
  ],
} satisfies ReminderCopyProps;

export default ReminderCopy;
