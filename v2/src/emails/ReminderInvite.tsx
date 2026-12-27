/**
 * The invitation to get a case's deadline reminders, sent to the second address its owner entered
 * (convex/reminderRecipients.ts): who asked, which case, what the reminders hold, one button, and a way never to be
 * invited again. No way into the app.
 */
import { EmailLayout, Facts, LineLink, MainButton, Para, Small } from "./components";
import { INVITE_DAYS, sentenceStart } from "../../convex/lib/reminderRecipients";

export interface ReminderInviteProps {
  /** Who asked, as the email may show it (convex/lib/reminderRecipients.ts, `inviterName`). */
  inviter: string;
  /** "Robotics Engineer at ACME Robotics", or "a PERM case" (convex/lib/reminderRecipients.ts, `safeCaseLine`). */
  caseLine: string;
  /** Absolute, row-scoped confirmation URL. */
  confirmUrl: string;
  /** Absolute "Don't invite me again" URL, signed for its own purpose (reminderDeclinePurpose). */
  declineUrl: string;
}

export function ReminderInvite({ inviter, caseLine, confirmUrl, declineUrl }: ReminderInviteProps) {
  return (
    <EmailLayout
      previewText="Confirm and you’ll get this case’s deadline reminders. Ignore it and nothing more is sent."
      hideSettingsLink
      footerText="This address was entered by a PERM Tracker user for a case’s deadline reminders. It isn’t confirmed, so nothing else will be sent."
      hero={{ title: "Get this case’s deadline reminders", tint: "blue", picture: "date" }}
    >
      <Facts rows={[{ label: "Deadline reminders for", value: caseLine }]} />
      <Para>
        {sentenceStart(inviter)} tracks this PERM case on PERM Tracker and asked us to send you its deadline reminders too.
      </Para>
      <Para>
        When one of the case’s deadlines comes near, we’ll email you its name and its date. The emails name the employer, the
        job title and the deadlines, and nothing else from the case. Each one has a link that stops them with one click.
      </Para>
      <MainButton href={confirmUrl}>Confirm the reminders</MainButton>
      <Small>
        If you don’t want these, ignore this email. Nothing more will be sent, and we’ll delete your address in {INVITE_DAYS}{" "}
        days. Don’t want to be asked again? Use this link, and no one on PERM Tracker can invite this address again.
      </Small>
      <LineLink href={declineUrl}>Don’t invite me again</LineLink>
    </EmailLayout>
  );
}

ReminderInvite.PreviewProps = {
  inviter: "Jordan Lee",
  caseLine: "Robotics Engineer at ACME Robotics",
  confirmUrl: "https://permtracker.app/case-alert/reminders/confirm?token=preview&r=preview",
  declineUrl: "https://permtracker.app/case-alert/reminders/decline?token=preview&r=preview",
} satisfies ReminderInviteProps;

export default ReminderInvite;
