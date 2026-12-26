/** The email behind "Send test email" in Settings: it arrived, so notifications work. */
import { EmailLayout, MainButton, Para } from "./components";
import { SITE_URL } from "../../convex/lib/links";
import { NOTIFICATION_SETTINGS_PATH } from "../../convex/lib/mailKinds";

export interface TestEmailProps {
  /** The Notifications tab in Settings. */
  settingsUrl?: string;
}

export function TestEmail({ settingsUrl = `${SITE_URL}${NOTIFICATION_SETTINGS_PATH}` }: TestEmailProps) {
  return (
    <EmailLayout
      previewText="Your email notifications are working."
      hero={{ title: "Your test email arrived", tint: "lime", picture: "email" }}
      footerText="This is a test email from PERM Tracker, sent because you asked for one."
      hideSettingsLink
      settingsUrl={settingsUrl}
    >
      <Para>Your email notifications are working. You&rsquo;ll get deadline reminders, status updates and alerts at this address.</Para>
      <MainButton href={settingsUrl}>Manage notification settings</MainButton>
    </EmailLayout>
  );
}

TestEmail.PreviewProps = {} satisfies TestEmailProps;

export default TestEmail;
