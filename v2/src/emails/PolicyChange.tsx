/**
 * The email asking an alert subscriber without an account to accept a policy change (convex/policyConsent.ts).
 *
 * Sent only after the owner bumps POLICY_CONSENT_VERSION for a change that affects information already given, and
 * runs the sweep by hand. What changed, that nothing applies until they accept, one button to the page that takes
 * the click (a POST behind it, so a mail scanner opening the link accepts nothing), and their way out.
 */
import { EmailLayout, MainButton, Para, Small } from "./components";

export interface PolicyChangeProps {
  /** Absolute link to the accept page, signed for this address and this version. */
  acceptUrl: string;
  /** The address's email preferences page. */
  prefsUrl: string;
  /** What this version changes, in one plain sentence (POLICY_CHANGE_SUMMARIES in convex/lib/policyConsent.ts). */
  summary: string;
}

export function PolicyChange({ acceptUrl, prefsUrl, summary }: PolicyChangeProps) {
  return (
    <EmailLayout
      previewText="We changed how we use information you've given us. Nothing changes for you until you accept."
      hero={{ title: "We updated our Privacy Policy and Terms" }}
      settingsUrl={prefsUrl}
      settingsLabel="Email preferences"
      footerText="You get this because this address receives email from PERM Tracker."
    >
      <Para>{summary}</Para>
      <Para>
        The change affects how we use information you&rsquo;ve already given us, so it waits for you. Until you accept it,
        your email from us keeps running under the version you last agreed to.
      </Para>
      <MainButton href={acceptUrl}>Read the change and accept</MainButton>
      <Small>
        You don&rsquo;t have to do anything else, and you can turn off our emails at any time from your email preferences.
      </Small>
    </EmailLayout>
  );
}

PolicyChange.PreviewProps = {
  acceptUrl: "https://permtracker.app/prefs/policy?token=preview&v=2027-02-01",
  prefsUrl: "https://permtracker.app/prefs?token=preview",
  summary: "We now share the number of alerts we send each month with a research partner, never who gets them.",
} satisfies PolicyChangeProps;

export default PolicyChange;
