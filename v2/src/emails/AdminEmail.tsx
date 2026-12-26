/**
 * A letter from the team: a support reply, or a note from the admin page. It reads like one, so it opens on the greeting
 * and ends on the sign-off, with no title over it and no button under it. `kind: "notice"` is the other use, an automatic
 * notice to the admin address, which has a title and a way to the admin page and no greeting.
 */
import { Hr, Link, Section, Text } from "react-email";
import * as React from "react";

import { EmailLayout, MainButton, Para } from "./components";
import { SANS_STACK } from "./components/QueueStamp";
import { SITE_URL } from "../../convex/lib/links";

export interface AdminEmailProps {
  /** Recipient's name */
  recipientName: string;
  /** The email's subject, a notice's title. */
  subject: string;
  /** Plain text body from the admin */
  body: string;
  /** The site a notice's button opens the admin page of. */
  appUrl?: string;
  /**
   * "message" (default): the team writing to a person, a support reply or a
   * note from the admin page. "notice": an automatic notice to the admin
   * address (errors, queues, the server watch), with no greeting or sign-off
   * and a button to the admin page.
   */
  kind?: "message" | "notice";
  /** The person's own message, quoted under a reply so it never arrives out of the blue (convex/lib/replyQuote.ts). */
  quoted?: { intro: string; text: string } | null;
}

/** Plain text as written: a blank line starts a paragraph, a line break stays a line break. */
function paragraphs(text: string): React.ReactNode[] {
  return text.split(/\n\n+/).map((paragraph, i) => (
    <React.Fragment key={i}>
      {paragraph.split("\n").map((line, j) => (
        <React.Fragment key={j}>
          {j > 0 ? <br /> : null}
          {line}
        </React.Fragment>
      ))}
    </React.Fragment>
  ));
}

export function AdminEmail({ recipientName, subject, body, appUrl = SITE_URL, kind = "message", quoted = null }: AdminEmailProps) {
  if (kind === "notice") {
    return (
      <EmailLayout
        previewText={subject}
        hero={{ title: subject }}
        footerText="An automatic notice from PERM Tracker, sent to the admin address only."
        hideSettingsLink
      >
        {paragraphs(body).map((p, i) => (
          <Para key={i}>{p}</Para>
        ))}
        <MainButton href={`${appUrl}/admin`}>Open the admin page</MainButton>
      </EmailLayout>
    );
  }
  return (
    <EmailLayout
      previewText={body.replace(/\s+/g, " ").slice(0, 140)}
      footerText="The PERM Tracker team wrote this to you directly. Reply to this email to answer."
      hideSettingsLink
    >
      <Para>Hi {recipientName},</Para>
      {paragraphs(body).map((p, i) => (
        <Para key={i}>{p}</Para>
      ))}
      <Para>
        Best regards,
        <br />
        The PERM Tracker team
        <br />
        <Link href={SITE_URL} className="em-link" style={{ color: "#2A2A2A", textDecorationLine: "underline" }}>
          permtracker.app
        </Link>
      </Para>

      {/* The person's own message, so a reply never arrives out of the blue. */}
      {quoted ? (
        <Section>
          <Hr className="em-divider" style={styles.divider} />
          <Text className="em-text-secondary" style={styles.quoteIntro}>
            {quoted.intro}
          </Text>
          <Section style={styles.quoteBox}>
            {paragraphs(quoted.text).map((p, i) => (
              <Text key={i} className="em-text-secondary" style={styles.quoteText}>
                {p}
              </Text>
            ))}
          </Section>
        </Section>
      ) : null}
    </EmailLayout>
  );
}

const styles = {
  divider: { borderColor: "#D9D9D9", margin: "8px 0 16px 0" },
  quoteIntro: { fontFamily: SANS_STACK, color: "#5A5A5A", fontSize: "14px", lineHeight: "21px", margin: "0 0 8px 0" },
  quoteBox: { borderLeft: "3px solid #B0B0B6", paddingLeft: "14px" },
  quoteText: { fontFamily: SANS_STACK, color: "#5A5A5A", fontSize: "14px", lineHeight: "21px", margin: "0 0 10px 0" },
} as const;

AdminEmail.PreviewProps = {
  recipientName: "Jordan Lee",
  subject: "A quick update on your account",
  body:
    "Thanks for being an early PERM Tracker user. We wanted to let you know about a few improvements we shipped this week.\n\nDeadline reminders now arrive as a single daily digest instead of one email per case, and the weekly case summary has a cleaner layout.\n\nIf you run into anything or have a feature request, just reply to this email. We read every message.",
  appUrl: SITE_URL,
} satisfies AdminEmailProps;

export default AdminEmail;
