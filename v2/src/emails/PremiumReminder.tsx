/**
 * PremiumReminder Email Template
 * The premium processing reminders (convex/premiumReminders.ts), written from the site's one premium clock
 * (convex/lib/premiumReminder.ts):
 *
 * - **due**: today is USCIS's last day to approve, deny, or send a request for evidence or a notice of intent to deny.
 * - **owed**: that day passed with nothing on the case, so USCIS owes the premium fee back, and how to ask.
 *
 * Account mail: its way out is Settings, under Notifications (the footer's link), where the case's own deadline switch
 * stops it: the I-140's, or the H-1B and H-2's on a petition of those kinds (premiumReminderSwitch).
 */

import { Link, Section, Text } from "react-email";
import { EmailLayout } from "./components";
import { EmailKeepWhole } from "./components/EmailKeepWhole";
import { SITE_URL } from "../../convex/lib/links";
import { NOTIFICATION_SETTINGS_PATH } from "../../convex/lib/mailKinds";
import { CLOCK_FROM_WORDS, PREMIUM_REFUND_ASK, premiumReminderSwitch, type PremiumReminderContent } from "../../convex/lib/premiumReminder";
import { formatWeekdayDay } from "../../convex/lib/time";

export interface PremiumReminderProps {
  content: PremiumReminderContent;
  baseUrl?: string;
  settingsUrl?: string;
}

/** Why it came and what stops it, naming the switch the case's kind follows. */
function footerOf(c: PremiumReminderContent): string {
  const what = c.on === "i140" ? `a premium ${c.form ?? "I-140"}` : "a case with premium processing";
  const line = premiumReminderSwitch(c.on) === "emailDeadlineReminderWorkVisa" ? "H-1B and H-2" : "I-140";
  return `We send this on the day USCIS must act on ${what}, and once if that day passes with nothing on the case. Turning off ${line} deadline reminders in Settings stops it.`;
}

/** An O-1's clock counts from its filing until the case says premium was asked for later, so the email says how to fix it. */
const LATER_I907 = "If premium processing was asked for after filing, add the day USCIS received the I-907 to the case and the count runs from it.";

/** The email's paragraphs, in order, for each kind. */
function lines(c: PremiumReminderContent): { lead: string; rest: string[]; preview: string } {
  const day = formatWeekdayDay(c.deadline) ?? c.deadline;
  const from = CLOCK_FROM_WORDS[c.from];
  const fix = c.on === "o1" && c.from === "filing" ? [LATER_I907] : [];
  if (c.kind === "due") {
    return {
      lead: `Today, ${day}, is the last of USCIS's ${c.days} business days of premium processing for ${c.petition}, counted from ${from}.`,
      rest: [
        "By the end of today USCIS approves it, denies it, or sends a request for evidence or a notice of intent to deny.",
        "If nothing comes, USCIS refunds the premium fee and keeps working the case. If the day passes with nothing on the case, we'll email you about the refund.",
        "A day federal offices close, for weather or anything else, doesn't count, so the last day can move later.",
        ...fix,
      ],
      preview: `USCIS's last day of premium processing is today, ${day}.`,
    };
  }
  const read = c.readOn ? (formatWeekdayDay(c.readOn) ?? c.readOn) : null;
  return {
    lead: `USCIS's ${c.days} business days of premium processing for ${c.petition} ended on ${day}, counted from ${from}.${
      read ? ` When we checked the receipt on USCIS's Case Status page on ${read}, it still showed no decision or request for evidence.` : ""
    }`,
    rest: [
      "If USCIS didn't approve, deny, or send a request for evidence by that day, it refunds the premium fee and keeps working the case, unless it opened a fraud investigation (8 CFR 106.4(f)(4)). Your USCIS account shows what it sent and when.",
      PREMIUM_REFUND_ASK,
      "If USCIS did act by then, add the day to the case and its steps stay right.",
      ...fix,
    ],
    preview: `Premium processing ended on ${day}. USCIS's page still showed no decision.`,
  };
}

export function PremiumReminder({
  content,
  baseUrl = SITE_URL,
  settingsUrl = `${SITE_URL}${NOTIFICATION_SETTINGS_PATH}`,
}: PremiumReminderProps) {
  const l = lines(content);
  return (
    <EmailLayout previewText={l.preview} settingsUrl={settingsUrl} footerText={footerOf(content)}>
      <Section style={styles.intro}>
        <Text className="em-text" style={styles.greeting}>
          Hi {content.name},
        </Text>
        <Text className="em-text" style={styles.lead}>
          <EmailKeepWhole>{l.lead}</EmailKeepWhole>
        </Text>
        {l.rest.map((line) => (
          <Text key={line} className="em-text-body" style={styles.body}>
            <EmailKeepWhole>{line}</EmailKeepWhole>
          </Text>
        ))}
      </Section>

      <Section style={styles.ctaSection}>
        <Link href={`${baseUrl}${content.href}`} className="em-button-primary" style={styles.ctaButton}>
          Open this case
        </Link>
      </Section>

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

/** Preview props for the React Email dev server: the day itself, on someone's own I-140. */
PremiumReminder.PreviewProps = {
  content: {
    kind: "due",
    on: "i140",
    deadline: "2026-12-21",
    days: 15,
    from: "receipt",
    name: "Jordan",
    petition: "your I-140",
    href: "/cases/sample-case-id",
  },
  baseUrl: SITE_URL,
} satisfies PremiumReminderProps;
