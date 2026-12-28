/**
 * The invitation to work on a firm's cases (convex/team.ts): who asked, what accepting means, and one button to the
 * invitation's page. No other way into the app, and what happens if it's ignored.
 */
import { EmailLayout, MainButton, Para, Small } from "./components";
import { inviterAtStart } from "../../convex/lib/clientCaseLinks";
import { COLLEAGUE_CAN, COLLEAGUE_CANT } from "../../convex/lib/team";

export interface TeamInviteProps {
  /** Who asked, as the email may show it (convex/lib/clientCaseLinks.ts, `clientInviterLabel`). */
  inviter: string;
  /** The invitation's page, its key after the `#` (convex/lib/team.ts, `teamAcceptUrl`). */
  acceptUrl: string;
  /** The last day the link works, as a long date ("December 21, 2026"). */
  worksUntil: string;
}

export function TeamInvite({ inviter, acceptUrl, worksUntil }: TeamInviteProps) {
  const who = inviterAtStart(inviter);
  return (
    <EmailLayout
      previewText="Accept and you’ll work on their cases with your own sign-in. Ignore it and nothing more is sent."
      hideSettingsLink
      footerText="A PERM Tracker user entered this address to add a colleague. Nothing else will be sent to it unless you accept."
      hero={{ title: `${who} invited you to their team`, tint: "blue", picture: "folder" }}
    >
      <Para>{`Once you accept, you can ${COLLEAGUE_CAN}. ${COLLEAGUE_CANT}`}</Para>
      <MainButton href={acceptUrl}>See the invitation</MainButton>
      <Para>
        They see your email address and which cases you add or change. They never see your own cases. Either of you can end
        it at any time.
      </Para>
      <Para>
        To accept, sign in to PERM Tracker with this email address, or make an account with it first. The link works until{" "}
        {worksUntil}.
      </Para>
      <Small>
        If you weren’t expecting this, ignore it. Nothing more will be sent, and we’ll delete your address when the
        invitation ends. You can also decline it with one click on the invitation’s page.
      </Small>
    </EmailLayout>
  );
}

TeamInvite.PreviewProps = {
  inviter: "Jordan Lee",
  acceptUrl: "https://permtracker.app/cases/team/accept#ptm_PreviewKey000000000000000000000000000000",
  worksUntil: "January 11, 2027",
} satisfies TeamInviteProps;

export default TeamInvite;
