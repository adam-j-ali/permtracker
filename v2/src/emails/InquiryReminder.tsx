/**
 * InquiryReminder Email Template
 * The first day USCIS takes a question about a pending step of a case (convex/inquiryReminders.ts). One email names
 * every step that reached its day that morning, each linked to its case, with how to ask.
 *
 * Account mail: its way out is Settings, under Notifications (the footer's link).
 */

import { Link, Section, Text } from "react-email";
import { EmailLayout } from "./components";
import { EmailKeepWhole } from "./components/EmailKeepWhole";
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
  const lead = only ? `You can ask USCIS about ${only.what} now.` : `You can ask USCIS about ${content.items.length} waiting cases now.`;
  return (
    <EmailLayout previewText={lead} settingsUrl={settingsUrl} footerText={FOOTER}>
      <Section style={styles.intro}>
        <Text className="em-text" style={styles.greeting}>
          Hi {content.name},
        </Text>
        <Text className="em-text" style={styles.lead}>
          <EmailKeepWhole>{lead}</EmailKeepWhole>
        </Text>
        {content.items.map((item) => (
          <Text key={`${item.href} ${item.what}`} className="em-text-body" style={styles.body}>
            {only ? null : (
              <>
                <Link href={`${baseUrl}${item.href}`} className="em-link" style={styles.itemLink}>
                  <EmailKeepWhole>{item.what.charAt(0).toUpperCase() + item.what.slice(1)}</EmailKeepWhole>
                </Link>
                {": "}
              </>
            )}
            {why(item.published)}
          </Text>
        ))}
        <Text className="em-text-body" style={styles.body}>
          USCIS moves these dates when it posts new times, so check its own page first. This guide has the link, who to
          ask and what to have ready.
        </Text>
      </Section>

      <Section style={styles.ctaSection}>
        <Link href={`${baseUrl}/tools/uscis-case-inquiry`} className="em-button-primary" style={styles.ctaButton}>
          How to ask USCIS
        </Link>
      </Section>
      {only ? (
        <Section style={styles.ctaSection}>
          <Text className="em-text-body" style={styles.body}>
            <Link href={`${baseUrl}${only.href}`} className="em-link" style={styles.itemLink}>
              Open this case
            </Link>
          </Text>
        </Section>
      ) : null}

      <Section style={styles.signoff}>
        <Text className="em-text" style={styles.signoffName}>
          The PERM Tracker team
        </Text>
      </Section>
    </EmailLayout>
  );
}

const styles = {
  intro: { marginBottom: "12px" },
  greeting: {
    color: "#18181b",
    fontSize: "20px",
    fontWeight: "700" as const,
    margin: "0 0 12px 0",
  },
  lead: {
    color: "#18181b",
    fontSize: "17px",
    fontWeight: "700" as const,
    lineHeight: "26px",
    margin: "0 0 14px 0",
  },
  body: {
    color: "#3f3f46",
    fontSize: "15px",
    lineHeight: "24px",
    margin: "0 0 12px 0",
  },
  itemLink: { color: "#18181b", fontWeight: "700" as const, textDecoration: "underline" },
  ctaSection: { textAlign: "center" as const, marginTop: "20px" },
  ctaButton: {
    display: "inline-block",
    backgroundColor: "#2ECC40",
    color: "#000001",
    padding: "14px 28px",
    fontSize: "14px",
    fontWeight: "700" as const,
    textDecoration: "none",
    border: "2px solid #000001",
  },
  signoff: { marginTop: "20px" },
  signoffName: {
    color: "#18181b",
    fontSize: "15px",
    fontWeight: "700" as const,
    margin: "0",
  },
} as const;

/** Preview props for the React Email dev server: one step on someone's own case. */
InquiryReminder.PreviewProps = {
  content: { name: "Jordan", items: [{ what: "your I-485", published: "2026-12-15", href: "/cases/sample-case-id" }] },
  baseUrl: SITE_URL,
} satisfies InquiryReminderProps;
