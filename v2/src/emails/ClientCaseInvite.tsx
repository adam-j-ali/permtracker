/**
 * The email inviting a client to see a case an account keeps for them, or someone a person chose to see that person's
 * own case (`own`, behind OWN_CASE_SHARING_OPEN) (convex/clientCaseLinks.ts).
 *
 * It says who asked (the account's display name, else its own confirmed address, else "a PERM Tracker user":
 * clientInviterLabel), which case (the job title at the employer, or "a PERM case" when either isn't plain text:
 * safeCaseLine), what accepting means, and until when the link works, with one button. Nothing else from the case is
 * in it. The button opens a signed-in page that shows the invitation with an Accept and a Decline button: opening the
 * link accepts nothing. Ignored, nothing else is sent, and the address is erased when the invitation ends.
 */
import { Section, Text } from "react-email";
import { EmailButton, EmailLayout } from "./components";
import { SANS_STACK } from "./components/QueueStamp";
import { inviteOpening, inviterAtStart, whatInviterSees } from "../../convex/lib/clientCaseLinks";

export interface ClientCaseInviteProps {
  /** Who asked, as the email may show it (convex/lib/clientCaseLinks.ts, `clientInviterLabel`). */
  inviter: string;
  /** "Robotics Engineer at ACME Robotics", or "a PERM case" (convex/lib/reminderRecipients.ts, `safeCaseLine`). */
  caseLine: string;
  /** The invitation's page, its key after the `#` (convex/lib/clientCaseLinks.ts, `clientAcceptUrl`). */
  acceptUrl: string;
  /** The last day the link works, as a long date ("December 21, 2026"). */
  worksUntil: string;
  /** The sender's own case, shared by them, rather than one an account keeps for its client. */
  own?: boolean;
  /** The reader may choose to show more of their account later (whatInviterSees). */
  mayShow?: boolean;
  /** The reader may suggest a missing date (whatInviterSees). */
  maySuggest?: boolean;
}

export function ClientCaseInvite({ inviter, caseLine, acceptUrl, worksUntil, own = false, mayShow = false, maySuggest = false }: ClientCaseInviteProps) {
  const who = inviterAtStart(inviter);
  return (
    <EmailLayout
      previewText="Accept and you’ll see this case in your own account, read-only. Ignore it and nothing more is sent."
      hideSettingsLink
      footerText="A PERM Tracker user entered this address to share a case with you. Nothing else will be sent to it unless you accept."
    >
      <Section style={styles.stamp}>
        <Text className="em-text-secondary" style={styles.stampEyebrow}>A case shared with you</Text>
        <Text className="em-text" style={styles.stampValue}>{caseLine}</Text>
      </Section>

      <Text className="em-text-body" style={styles.body}>
        {inviteOpening(who, own)}
      </Text>

      <Text className="em-text-body" style={styles.body}>
        Once you accept, the case shows in your account, read-only: its steps, its dates and where it stands. You can
        turn on email alerts for it. {whatInviterSees(who, mayShow, maySuggest)} Either of
        you can end the link at any time.
      </Text>

      <Section style={styles.cta}>
        <EmailButton href={acceptUrl} variant="primary">
          See the invitation
        </EmailButton>
      </Section>

      <Text className="em-text-secondary" style={styles.note}>
        To accept, sign in to PERM Tracker with this email address, or make an account with it first. The link works
        until {worksUntil}.
      </Text>

      <Text className="em-text-secondary" style={styles.note}>
        If you don&rsquo;t want to see this case, ignore this email. Nothing more will be sent, and we&rsquo;ll delete
        your address when the invitation ends. You can also decline it with one click on the invitation&rsquo;s page.
      </Text>
    </EmailLayout>
  );
}

ClientCaseInvite.PreviewProps = {
  inviter: "Jordan Lee",
  caseLine: "Robotics Engineer at ACME Robotics",
  acceptUrl: "https://permtracker.app/cases/shared/accept#pcl_PreviewKey000000000000000000000000000000",
  worksUntil: "December 21, 2026",
} satisfies ClientCaseInviteProps;

export default ClientCaseInvite;

const styles = {
  stamp: { marginBottom: "24px" },
  stampEyebrow: { fontFamily: SANS_STACK, color: "#5A5A5A", fontSize: "14px", margin: "0 0 4px 0" },
  stampValue: { fontFamily: SANS_STACK, color: "#1A1A1A", fontSize: "24px", fontWeight: 700, lineHeight: "30px", margin: 0 },
  body: { fontFamily: SANS_STACK, color: "#2A2A2A", fontSize: "16px", lineHeight: "26px", margin: "0 0 20px 0" },
  cta: { marginBottom: "20px" },
  note: { fontFamily: SANS_STACK, color: "#5A5A5A", fontSize: "14px", lineHeight: "20px", margin: "0 0 12px 0" },
} as const;
