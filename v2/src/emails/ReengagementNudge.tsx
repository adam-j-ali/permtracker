/**
 * ReengagementNudge Email Template
 *
 * Sent once when a user goes inactive, a warm "your cases are still tracked,
 * here’s the way back in" nudge. If it’s ignored and the user stays inactive,
 * the weekly digest auto-suppresses server-side (the in-app banner explains how
 * to turn it back on). Its one link stops the weekly case summary, and says so.
 */

import { EmailLayout, MainButton, Para, Small } from "./components";
import { SITE_URL } from "../../convex/lib/links";
import { NOTIFICATION_SETTINGS_PATH } from "../../convex/lib/mailKinds";

export interface ReengagementNudgeProps {
  /** First name (or display name) of the recipient. */
  userName: string;
  /** The account's live cases. Always one or more: an account with none isn't sent this (convex/reengagement.ts). */
  activeCaseCount: number;
  baseUrl?: string;
  settingsUrl?: string;
  /** One-click unsubscribe URL (omit to hide the link). */
  unsubscribeUrl?: string;
}

export function ReengagementNudge({
  userName,
  activeCaseCount,
  baseUrl = SITE_URL,
  settingsUrl = `${SITE_URL}${NOTIFICATION_SETTINGS_PATH}`,
  unsubscribeUrl,
}: ReengagementNudgeProps) {
  // Any kind of case, and a person waiting on USCIS as well as a firm's caseload: "PERM" would name the wrong one.
  const yourCases = activeCaseCount === 1 ? "Your case is" : `Your ${activeCaseCount} cases are`;
  return (
    <EmailLayout
      previewText={`${yourCases} still tracked. Here’s a quick way back in.`}
      settingsUrl={settingsUrl}
      hero={{ title: `${yourCases} still being tracked`, tint: "blue", picture: "folder" }}
      {...(unsubscribeUrl ? { stopLink: { href: unsubscribeUrl, label: "Stop the weekly case summary" } } : {})}
    >
      <Para>{`Hi ${userName},`}</Para>
      <Para>It’s been a while since you last checked in. Reminders for the deadlines on file keep coming.</Para>
      <MainButton href={`${baseUrl}/dashboard`}>Open PERM Tracker</MainButton>
      <Small>
        If we don’t hear from you, we’ll pause your weekly case summary to keep your inbox clear. You can turn it back on
        anytime in Settings.
      </Small>
    </EmailLayout>
  );
}

ReengagementNudge.PreviewProps = {
  userName: "Jake",
  activeCaseCount: 3,
  baseUrl: SITE_URL,
  settingsUrl: `${SITE_URL}${NOTIFICATION_SETTINGS_PATH}`,
  unsubscribeUrl: `${SITE_URL}/unsubscribe?token=SAMPLE`,
} satisfies ReengagementNudgeProps;

