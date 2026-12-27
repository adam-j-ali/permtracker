/**
 * The invitation to see a case someone shared (convex/clientCaseLinks.ts): who asked, which case, what accepting means,
 * and one button to the invitation's page. No other way into the app, and what happens if it's ignored.
 */
import { EmailLayout, Facts, MainButton, Para, Small } from "./components";
import { SHARED_DATES_SAID, inviteOpening, inviterAtStart, whatInviterSees } from "../../convex/lib/clientCaseLinks";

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
  /** The case's dates also show in the reader's calendar, Monday email and search (convex/lib/clientCaseLinks.ts sharedDatesOpen). */
  showsDates?: boolean;
}

export function ClientCaseInvite({ inviter, caseLine, acceptUrl, worksUntil, own = false, mayShow = false, maySuggest = false, showsDates = false }: ClientCaseInviteProps) {
  const who = inviterAtStart(inviter);
  return (
    <EmailLayout
      previewText="Accept and you’ll see this case in your own account, read-only. Ignore it and nothing more is sent."
      hideSettingsLink
      footerText="A PERM Tracker user entered this address to share a case with you. Nothing else will be sent to it unless you accept."
      hero={{ title: `${who} shared a case with you`, tint: "blue", picture: "folder" }}
    >
      <Facts rows={[{ label: "The case", value: caseLine }]} />
      <Para>{inviteOpening(who, own)}</Para>
      <MainButton href={acceptUrl}>See the invitation</MainButton>
      <Para>
        Once you accept, the case shows in your account, read-only: its steps, its dates and where it stands. You can turn on
        email alerts for it.{showsDates ? ` ${SHARED_DATES_SAID}` : ""}
      </Para>
      <Para>{`${whatInviterSees(who, mayShow, maySuggest)} Either of you can end the link at any time.`}</Para>
      <Para>
        To accept, sign in to PERM Tracker with this email address, or make an account with it first. The link works until{" "}
        {worksUntil}.
      </Para>
      <Small>
        If you don’t want to see this case, ignore this email. Nothing more will be sent, and we’ll delete your address when
        the invitation ends. You can also decline it with one click on the invitation’s page.
      </Small>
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
