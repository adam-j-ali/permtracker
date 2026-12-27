/**
 * An account's deletion, scheduled (with the day it happens and the way to cancel) or already done. What stays behind
 * is what the Privacy Policy (section 14) says stays, so neither version ever says "everything".
 */
import { Link } from "react-email";

import { EmailLayout, MainButton, Para, PartTitle } from "./components";

export interface AccountDeletionConfirmProps {
  /** User's display name or email */
  userName: string;
  /** The day it happens, or happened, in words: "January 25, 2027" */
  deletionDate: string;
  /** Where the deletion is cancelled (Settings) */
  cancelUrl: string;
  /** Where to write if they didn't ask for it */
  supportUrl?: string;
  /** Deleted already: no way back, so no button. */
  immediate?: boolean;
}

export function AccountDeletionConfirm({
  userName,
  deletionDate,
  cancelUrl,
  supportUrl = "mailto:support@permtracker.app",
  immediate = false,
}: AccountDeletionConfirmProps) {
  return (
    <EmailLayout
      previewText={
        immediate
          ? "Your account, your cases and your settings are permanently deleted, as requested."
          : "You can cancel any time before then, in Settings."
      }
      hero={{
        title: immediate ? "Your account was deleted" : `Your account will be deleted on ${deletionDate}`,
        red: "deleted",
        tint: "bad",
      }}
      footerText="You're receiving this email because deleting the PERM Tracker account at this address was requested."
      hideSettingsLink
    >
      {immediate ? (
        <Para>
          Hi {userName}, your PERM Tracker account, your cases and your settings were permanently deleted on{" "}
          {deletionDate}, as requested. Your profile, your notification history and your calendar sync settings went with
          them.
        </Para>
      ) : (
        <>
          <Para>
            Hi {userName}, we got your request to delete your PERM Tracker account. You have 30 days to cancel it, and your
            account works as usual until then.
          </Para>
          <MainButton href={cancelUrl}>Cancel the deletion</MainButton>
          <PartTitle>What gets deleted</PartTitle>
          <Para>
            Your account, all your cases and their data, your settings and your history. It can&rsquo;t be undone after{" "}
            {deletionDate}.
          </Para>
        </>
      )}
      <PartTitle>{immediate ? "What stays" : "What will stay"}</PartTitle>
      <Para>
        Reviews you wrote, star ratings you tapped in an email, and messages you sent us. To have those removed too, write
        to support@permtracker.app.
      </Para>
      <Para>
        If you didn&rsquo;t ask for this,{" "}
        <Link href={supportUrl} className="em-link-strong" style={{ color: "#000001", fontWeight: 600, textDecorationLine: "underline" }}>
          contact support immediately
        </Link>
        .
      </Para>
    </EmailLayout>
  );
}

AccountDeletionConfirm.PreviewProps = {
  userName: "Jordan",
  deletionDate: "January 25, 2027",
  cancelUrl: "https://permtracker.app/settings",
} satisfies AccountDeletionConfirmProps;

export default AccountDeletionConfirm;
