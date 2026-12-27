/**
 * The magic link to the email preference centre. Its whole job is to be trusted enough to click, so it looks like every
 * other email we send and holds one button.
 *
 * The off-only rule stands above the button: that asymmetry is why the link is safe to be replayable and never expire,
 * and the reader carries the risk if it isn't true.
 *
 * @module
 */
import { EmailLayout, MainButton, Para, Small } from "./components";

export interface EmailPreferencesLinkProps {
  /** Absolute, purpose-scoped preferences URL on the public site. */
  prefsUrl: string;
}

export function EmailPreferencesLink({ prefsUrl }: EmailPreferencesLinkProps) {
  return (
    <EmailLayout
      previewText="See everything PERM Tracker sends to this address, and turn any of it off."
      hero={{ title: "Choose what we email you" }}
      hideSettingsLink
      footerText="You're receiving this email because this link was requested from the email preferences page."
    >
      <Para>
        This page lists each alert PERM Tracker sends to this address. You can turn any of them off there, or stop all of it
        at once. The link can only turn things off, never on.
      </Para>
      <MainButton href={prefsUrl}>Open my email preferences</MainButton>
      <Small>If you didn&rsquo;t ask for this, ignore it. Nothing changes unless the link is used.</Small>
    </EmailLayout>
  );
}

EmailPreferencesLink.PreviewProps = {
  prefsUrl: "https://permtracker.app/prefs?token=preview",
} satisfies EmailPreferencesLinkProps;

export default EmailPreferencesLink;
