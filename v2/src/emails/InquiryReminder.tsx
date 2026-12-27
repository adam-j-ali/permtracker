/**
 * InquiryReminder Email Template
 * The first day USCIS takes a question about a pending step of a case (convex/inquiryReminders.ts). One email names
 * every step that reached its day that morning, each linked to its case, with how to ask.
 *
 * Account mail: its way out is Settings, under Notifications (the footer's link).
 */

import { EmailLayout, ItemList, LineLink, MainButton, Para } from "./components";
import type { InquiryReminderContent } from "../../convex/lib/inquiryReminder";
import { SITE_URL } from "../../convex/lib/links";
import { NOTIFICATION_SETTINGS_PATH } from "../../convex/lib/mailKinds";
import { longDate } from "../../convex/lib/months";

export interface InquiryReminderProps {
  content: InquiryReminderContent;
  baseUrl?: string;
  settingsUrl?: string;
}

const FOOTER =
  "We send this once for each step, on the first day USCIS takes a question about it. Turning off deadline reminders in Settings stops it.";

/** Why the day has come: USCIS's posted time, or its default for a form it posts none for. */
function why(published: string | null): string {
  return published
    ? `By the times USCIS posted on ${longDate(published) ?? published}, it has now waited longer than USCIS took to finish 93% of similar cases.`
    : "USCIS posts no time for it, so it takes questions six months after the receipt date, and that day has come.";
}

export function InquiryReminder({
  content,
  baseUrl = SITE_URL,
  settingsUrl = `${SITE_URL}${NOTIFICATION_SETTINGS_PATH}`,
}: InquiryReminderProps) {
  const only = content.items.length === 1 ? content.items[0]! : null;
  const lead = only ? `You can ask USCIS about ${only.what} now` : `You can ask USCIS about ${content.items.length} waiting cases now`;
  return (
    <EmailLayout previewText={`${lead}.`} settingsUrl={settingsUrl} footerText={FOOTER} hero={{ title: lead, tint: "blue" }}>
      {only ? (
        <Para>{why(only.published)}</Para>
      ) : (
        <ItemList
          items={content.items.map((item) => ({
            title: item.what.charAt(0).toUpperCase() + item.what.slice(1),
            href: `${baseUrl}${item.href}`,
            body: why(item.published),
          }))}
        />
      )}
      <Para>
        USCIS moves these dates when it posts new times, so check its own page first. This guide has the link, who to ask and what to
        have ready.
      </Para>
      <MainButton href={`${baseUrl}/tools/uscis-case-inquiry`}>How to ask USCIS</MainButton>
      {only ? <LineLink href={`${baseUrl}${only.href}`}>Open this case</LineLink> : null}
    </EmailLayout>
  );
}

/** Preview props for the React Email dev server: one step on someone's own case. */
InquiryReminder.PreviewProps = {
  content: { name: "Jordan", items: [{ what: "your I-485", published: "2026-12-15", href: "/cases/sample-case-id" }] },
  baseUrl: SITE_URL,
} satisfies InquiryReminderProps;
