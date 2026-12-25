/**
 * DaySevenCheckIn Email Template
 * Sent once, a week after an account is made (convex/daySevenEmail.ts), written around the person's own case and
 * ending with one question a person answers by reply. The same card is the check-in about every 60 days after it
 * (`occasion: "checkIn"`, convex/checkInEmail.ts): only the lead, the question and the footer change. The words come
 * from convex/lib/daySeven.ts:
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
import { noteQuestion, type DaySevenContent, type NoteOccasion } from "../../convex/lib/daySeven";

export interface DaySevenCheckInProps {
  content: DaySevenContent;
  /** The day-7 note (the default) or the check-in about every 60 days after it. */
  occasion?: NoteOccasion;
  baseUrl?: string;
  settingsUrl?: string;
}

/** How each note opens: the day-7 note says when the account was made; the check-in, that it's a check-in. */
const OPENING: Record<NoteOccasion, string> = {
  daySeven: "You made your PERM Tracker account a week ago.",
  checkIn: "A short check-in from PERM Tracker.",
};

/** Why the note came, in the footer, and how to stop it. */
const FOOTER: Record<NoteOccasion, string> = {
  daySeven: "We send this once, a week after an account is made.",
  checkIn: "We send this about every two months, written around your own cases. Turning off product updates in Settings stops it.",
};

/** The lead under the greeting, the button and its page, for each version and side. */
function framing(c: DaySevenContent, occasion: NoteOccasion): { lead: string; cta: string; ctaPath: string; preview: string } {
  const waiting = c.side === "waiting";
  const open = OPENING[occasion];
  const when = occasion === "checkIn" ? "today" : "a week in";
  switch (c.body.kind) {
    case "road":
      return {
        lead: `${open} Here's where your case stands.`,
        cta: "Open your journey",
        ctaPath: "/dashboard",
        preview: c.body.step ? `${c.body.title}, ${c.body.step.replace(/^Now: /, "now at ")}.` : `Where your case stands, ${when}.`,
      };
    case "cases": {
      const n = c.body.count;
      const lead =
        occasion === "checkIn"
          ? waiting
            ? `${open} ${n === 1 ? "Your case is saved in your account." : `Your ${n} cases are saved in your account.`}`
            : `${open} You have ${n} ${n === 1 ? "case" : "cases"} in your account.`
          : waiting
            ? n === 1
              ? "You made your PERM Tracker account a week ago, and your case is saved in it."
              : `You made your PERM Tracker account a week ago, and your ${n} cases are saved in it.`
            : `You made your PERM Tracker account a week ago, and you have ${n} ${n === 1 ? "case" : "cases"} in it.`;
      return waiting
        ? { lead, cta: "Open your journey", ctaPath: "/dashboard", preview: `Where your case stands, ${when}.` }
        : { lead, cta: "Open your cases", ctaPath: "/cases", preview: `Your cases and what's next, ${when}.` };
    }
    case "none":
      return waiting
        ? {
            lead: `${open} Add your DOL case number, or a USCIS receipt number, and your road fills in: the step you're on, what happens on it, and how people who filed when you did are getting on.`,
            cta: "Add your case",
            ctaPath: "/dashboard",
            preview: "Add your case number and your road fills in.",
          }
        : {
            lead: `${open} Add your first case and it works out every deadline from the dates you enter, with a reminder before each one.`,
            cta: "Create your first case",
            ctaPath: "/cases/new",
            preview: "Add your first case and every deadline is worked out for you.",
          };
  }
}

export function DaySevenCheckIn({
  content,
  occasion = "daySeven",
  baseUrl = SITE_URL,
  settingsUrl = `${SITE_URL}${NOTIFICATION_SETTINGS_PATH}`,
}: DaySevenCheckInProps) {
  const f = framing(content, occasion);
  const body = content.body;
  return (
    <EmailLayout
      previewText={f.preview}
      settingsUrl={settingsUrl}
      footerText={FOOTER[occasion]}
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
          {body.place ? (
            <Text className="em-text" style={styles.line}>
              <EmailKeepWhole>{body.place}</EmailKeepWhole>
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
          {noteQuestion(occasion)}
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
