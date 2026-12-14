/**
 * DaySevenCheckIn Email Template
 * Sent once, a week after an account is made (convex/daySevenEmail.ts), written around the person's own case and
 * ending with one question a person answers by reply. The words come from convex/lib/daySeven.ts:
 *
 * - **road**: someone waiting on their own green card. Their road's card: its title, the step it's on, what happens
 *   on that step, and what we watch for it, then their journey.
 * - **cases**: a case manager (or someone waiting with no green card road). How many cases, the next deadline, and
 *   what we watch, then their cases.
 * - **none**: no case yet. One line on what adding one does, and the button to add it.
 *
 * Account mail: its way out is Settings, under Notifications (the footer's link), never a token page.
 */

import { Link, Section, Text } from "react-email";
import { EmailLayout } from "./components";
import { EmailKeepWhole } from "./components/EmailKeepWhole";
import { SITE_URL } from "../../convex/lib/links";
import { NOTIFICATION_SETTINGS_PATH } from "../../convex/lib/mailKinds";
import { DAY_SEVEN_QUESTION, type DaySevenContent } from "../../convex/lib/daySeven";

export interface DaySevenCheckInProps {
  content: DaySevenContent;
  baseUrl?: string;
  settingsUrl?: string;
}

/** The lead under the greeting, the button and its page, for each version and side. */
function framing(c: DaySevenContent): { lead: string; cta: string; ctaPath: string; preview: string } {
  const waiting = c.side === "waiting";
  switch (c.body.kind) {
    case "road":
      return {
        lead: "You made your PERM Tracker account a week ago. Here's where your case stands.",
        cta: "Open your journey",
        ctaPath: "/dashboard",
        preview: c.body.step ? `${c.body.title}, ${c.body.step.replace(/^Now: /, "now at ")}.` : "Where your case stands, a week in.",
      };
    case "cases": {
      const n = c.body.count;
      const lead = waiting
        ? n === 1
          ? "You made your PERM Tracker account a week ago, and your case is saved in it."
          : `You made your PERM Tracker account a week ago, and your ${n} cases are saved in it.`
        : `You made your PERM Tracker account a week ago, and you have ${n} ${n === 1 ? "case" : "cases"} in it.`;
      return waiting
        ? { lead, cta: "Open your journey", ctaPath: "/dashboard", preview: "Where your case stands, a week in." }
        : { lead, cta: "Open your cases", ctaPath: "/cases", preview: "Your cases and what's next, a week in." };
    }
    case "none":
      return waiting
        ? {
            lead: "You made your PERM Tracker account a week ago. Add your DOL case number, or a USCIS receipt number, and your road fills in: the step you're on, what happens on it, and how people who filed when you did are getting on.",
            cta: "Add your case",
            ctaPath: "/dashboard",
            preview: "Add your case number and your road fills in.",
          }
        : {
            lead: "You made your PERM Tracker account a week ago. Add your first case and it works out every deadline from the dates you enter, with a reminder before each one.",
            cta: "Create your first case",
            ctaPath: "/cases/new",
            preview: "Add your first case and every deadline is worked out for you.",
          };
  }
}

export function DaySevenCheckIn({
  content,
  baseUrl = SITE_URL,
  settingsUrl = `${SITE_URL}${NOTIFICATION_SETTINGS_PATH}`,
}: DaySevenCheckInProps) {
  const f = framing(content);
  const body = content.body;
  return (
    <EmailLayout
      previewText={f.preview}
      settingsUrl={settingsUrl}
      footerText="We send this once, a week after an account is made."
    >
      <Section style={styles.intro}>
        <Text className="em-text" style={styles.greeting}>
          Hi {content.name},
        </Text>
        <Text className="em-text-body" style={styles.lead}>
          {f.lead}
        </Text>
      </Section>

      {body.kind === "road" ? (
        <Section className="em-card" style={styles.card}>
          <Text className="em-text-body" style={styles.cardTitle}>
            <EmailKeepWhole>{body.title}</EmailKeepWhole>
          </Text>
          {body.step ? (
            <Text className="em-text" style={styles.step}>
              <EmailKeepWhole>{body.step}</EmailKeepWhole>
            </Text>
          ) : null}
          {body.normal ? (
            <Text className="em-text" style={styles.line}>
              <EmailKeepWhole>{body.normal}</EmailKeepWhole>
            </Text>
          ) : null}
          {body.watch.map((w) => (
            <Text key={w} className="em-text-body" style={styles.watch}>
              {w}
            </Text>
          ))}
          <Link href={`${baseUrl}${body.href}`} className="em-link" style={styles.cardLink}>
            See every step
          </Link>
        </Section>
      ) : null}

      {body.kind === "cases" ? (
        <>
          {body.next ? (
            <Section className="em-card" style={styles.card}>
              <Text className="em-text-body" style={styles.cardTitle}>
                Next deadline
              </Text>
              <Text className="em-text" style={styles.deadline}>
                <EmailKeepWhole>{`${body.next.what}: ${body.next.day}`}</EmailKeepWhole>
              </Text>
              <Text className="em-text-body" style={styles.line}>
                {body.next.caseName}
              </Text>
              <Link href={`${baseUrl}${body.next.href}`} className="em-link" style={styles.cardLink}>
                Open this case
              </Link>
            </Section>
          ) : null}
          {body.watch.map((w) => (
            <Text key={w} className="em-text-body" style={styles.watch}>
              {w}
            </Text>
          ))}
        </>
      ) : null}

      <Section style={styles.ctaSection}>
        <Link href={`${baseUrl}${f.ctaPath}`} className="em-button-primary" style={styles.ctaButton}>
          {f.cta}
        </Link>
      </Section>

      <Section style={styles.ask}>
        <Text className="em-text" style={styles.question}>
          {DAY_SEVEN_QUESTION}
        </Text>
        <Text className="em-text-body" style={styles.lead}>
          Reply to this email and tell us. A person reads every reply.
        </Text>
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
  intro: { marginBottom: "20px" },
  greeting: {
    color: "#18181b",
    fontSize: "20px",
    fontWeight: "700" as const,
    margin: "0 0 12px 0",
  },
  lead: {
    color: "#3f3f46",
    fontSize: "15px",
    lineHeight: "24px",
    margin: "0 0 12px 0",
  },
  card: {
    backgroundColor: "#fafafa",
    border: "2px solid #000001",
    padding: "16px 18px 4px",
    marginBottom: "16px",
  },
  cardTitle: {
    color: "#52525b",
    fontSize: "14px",
    fontWeight: "700" as const,
    lineHeight: "20px",
    margin: "0 0 4px 0",
  },
  step: {
    color: "#18181b",
    fontSize: "22px",
    fontWeight: "800" as const,
    lineHeight: "28px",
    margin: "0 0 10px 0",
  },
  deadline: {
    color: "#18181b",
    fontSize: "18px",
    fontWeight: "800" as const,
    lineHeight: "26px",
    margin: "0 0 6px 0",
  },
  line: {
    color: "#18181b",
    fontSize: "15px",
    lineHeight: "22px",
    margin: "0 0 8px 0",
  },
  watch: {
    color: "#3f3f46",
    fontSize: "15px",
    lineHeight: "22px",
    margin: "0 0 8px 0",
  },
  cardLink: {
    display: "inline-block",
    color: "#18181b",
    fontSize: "14px",
    fontWeight: "700" as const,
    lineHeight: "20px",
    padding: "12px 0",
    textDecoration: "underline",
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
  ask: {
    borderTop: "2px solid #e4e4e7",
    marginTop: "28px",
    paddingTop: "20px",
  },
  question: {
    color: "#18181b",
    fontSize: "17px",
    fontWeight: "700" as const,
    lineHeight: "24px",
    margin: "0 0 8px 0",
  },
  signoff: { marginTop: "20px" },
  signoffName: {
    color: "#18181b",
    fontSize: "15px",
    fontWeight: "700" as const,
    margin: "0",
  },
} as const;

/** Preview props for the React Email dev server: the waiting side's road. */
DaySevenCheckIn.PreviewProps = {
  content: {
    side: "waiting",
    name: "Jordan",
    body: {
      kind: "road",
      title: "Your green card",
      step: "Now: I-140",
      normal: "USCIS decides the immigrant petition.",
      watch: ["Each Monday, your summary email shows where it stands."],
      href: "/cases/sample-case-id",
    },
  },
  baseUrl: SITE_URL,
} satisfies DaySevenCheckInProps;
