/**
 * WelcomeEmail Template
 * Sent after signup (post-verification / OAuth completion), in the words of the side the account picked:
 * someone waiting on their own green card, or someone managing cases.
 *
 * Features:
 * - A plain heading (no banner: owner, Oct 15 2026, lime or dark, never the
 *   pale highlighter green)
 * - The four things it does for that side, on one black panel with lime markers
 * - The main action (the green card home, or a first case), then the guide links for that side
 * - The review ask as five numbered boxes (RatingRow), each opening the form with its score picked and the source
 *   "welcome-email" kept with the review
 * - A team sign-off
 * - Dark mode support via CSS classes
 */

import { Text, Section, Link } from "react-email";
import { EmailLayout } from "./components";
import { RatingRow } from "./components/RatingRow";
import { ctaSectionStyle } from "./components/emailStyles";
import { SITE_URL } from "../../convex/lib/links";
import type { Side } from "../../convex/lib/audience";

export interface WelcomeEmailProps {
  /** User's display name */
  userName: string;
  /** Base URL for the app */
  baseUrl?: string;
  /** Which side the account is on (convex/lib/audience.ts): waiting on a green card, or managing cases. */
  side?: Side;
  /** The review form's address with this reader's address sealed in (siteReviews.reviewLinkFor); the boxes add the score. */
  reviewUrl?: string;
}

type Feature = { title: string; desc: string };

/** What each side gets from its first case or number, in the order the app shows it. */
const FEATURES: Record<Side, Feature[]> = {
  waiting: [
    { title: "Where you are, and what comes next", desc: "Every step from the wage request to the card, with the likely month of each one still ahead" },
    { title: "Your own numbers", desc: "DOL's estimate for your PERM, the cases still ahead of yours, and your line in the visa bulletin" },
    { title: "People like you", desc: "How many who filed in your month have their answer, from DOL's files and the timelines people share" },
    { title: "An email the day it changes", desc: "When DOL or USCIS changes your case, and when the bulletin moves your priority date" },
  ],
  managing: [
    { title: "Every deadline, worked out", desc: "Wage expiration, the recruitment clocks, the ETA 9089 filing window and the I-140 cutoff, with reminders before each one" },
    { title: "Past the PERM, to the green card", desc: "The I-485 or the consulate, the work permit and the card, with an email when the case's visa bulletin line moves" },
    { title: "Job descriptions you can reuse", desc: "Pull a job description from an earlier case into a new one" },
    { title: "An assistant for your caseload", desc: "Ask it to review your cases and point out what needs attention" },
  ],
};

const WORDS: Record<Side, { preview: string; lead: string; panel: string; cta: string; ctaPath: string }> = {
  waiting: {
    preview: "Your account is ready: where your green card stands, what comes next and when, and an email the day it changes.",
    lead: "Add your case number, or a USCIS receipt number, and your green card home fills in: the step you're on, when the next one is likely, and how people who filed when you did are getting on.",
    panel: "From your first number",
    cta: "Open your green card",
    ctaPath: "/dashboard",
  },
  managing: {
    preview: "Your account is ready: every PERM deadline on your cases, worked out in one place.",
    lead: "It keeps every case in one place, PERM or family-based, and works out each deadline from the dates you enter. Each case's USCIS receipts sit beside it, with an alert one click away.",
    panel: "From your first case",
    cta: "Create your first case",
    ctaPath: "/cases/new",
  },
};

/**
 * Welcome email template sent to new users after signup, in the words of the side they picked.
 */
export function WelcomeEmail({
  userName,
  baseUrl = SITE_URL,
  side = "managing",
  reviewUrl,
}: WelcomeEmailProps) {
  const w = WORDS[side];
  return (
    <EmailLayout
      previewText={w.preview}
      footerText="You're receiving this email because a PERM Tracker account was created with this address."
      hideSettingsLink
    >
      <Text className="em-text-secondary" style={styles.eyebrow}>Welcome to PERM Tracker</Text>
      <Text className="em-text" style={styles.heading}>{`Hi ${userName}, your account is ready.`}</Text>
      <Text className="em-text-body" style={styles.bodyText}>
        {w.lead}
      </Text>

      {/* What it does, on a black panel: dark in every client, white and lime on it. */}
      <Section style={styles.panel}>
        <Text style={styles.panelLabel}>{w.panel}</Text>
        <table width="100%" cellPadding="0" cellSpacing="0" role="presentation">
          <tbody>
            {FEATURES[side].map((f) => (
              <tr key={f.title}>
                <td style={styles.featureMarkerCell}>
                  <div style={styles.featureMarker}>&nbsp;</div>
                </td>
                <td style={styles.featureContent}>
                  <Text style={styles.featureTitle}>{f.title}</Text>
                  <Text style={styles.featureDesc}>{f.desc}</Text>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      {/* The main action right after what it does. */}
      <Section style={ctaSectionStyle}>
        <Link href={`${baseUrl}${w.ctaPath}`} className="em-button-primary" style={styles.ctaButton}>
          {w.cta}
        </Link>
      </Section>

      {/* Guide links */}
      <Section style={styles.linksSection}>
        {side === "waiting" ? (
          <Text className="em-text-body" style={styles.bodyText}>
            No case number to hand?{" "}
            <Link href={`${baseUrl}/guides/find-your-dol-case-number`} className="em-link-blue" style={styles.inlineLink}>
              Find your DOL case number
            </Link>{" "}
            by your employer&apos;s name, and{" "}
            <Link href={`${baseUrl}/guides/getting-started#your-green-card`} className="em-link-blue" style={styles.inlineLink}>
              getting started
            </Link>{" "}
            walks through your green card home.
          </Text>
        ) : (
          <>
            <Text className="em-text-body" style={styles.bodyText}>
              <Link href={`${baseUrl}/guides/getting-started`} className="em-link-blue" style={styles.inlineLink}>
                Getting started with PERM Tracker
              </Link>{" "}
              walks through a first case, and{" "}
              <Link href={`${baseUrl}/guides/ultimate-perm-guide-2026`} className="em-link-blue" style={styles.inlineLink}>
                the PERM guide for 2026
              </Link>{" "}
              covers the whole process.
            </Text>
            <Text className="em-text-body" style={styles.bodyText}>
              Waiting on a case of your own?{" "}
              <Link href={`${baseUrl}/perm-case-status`} className="em-link-blue" style={styles.inlineLink}>
                PERM case status
              </Link>{" "}
              reads your DOL case number, and the{" "}
              <Link href={`${baseUrl}/uscis-case-status`} className="em-link-blue" style={styles.inlineLink}>
                USCIS case status page
              </Link>{" "}
              reads its receipt number, with an email when either changes.
            </Text>
          </>
        )}
      </Section>

      {/* The review ask: five boxes, each opening the review form with that score picked. */}
      <RatingRow
        question="How's PERM Tracker so far?"
        baseUrl={reviewUrl ?? `${baseUrl}/reviews?from=welcome-email#write`}
        lowLabel="Not good"
        highLabel="Very good"
        hint="Pick a number. One tap saves it, and the page it opens has room for a few words, or reply to this email. We read every message."
      />

      {/* Sign-off: the team, like the articles' bylines (owner's call, Oct 2 2026). */}
      <Section style={styles.signoff}>
        <Text className="em-text" style={styles.signoffName}>
          The PERM Tracker team
        </Text>
      </Section>
    </EmailLayout>
  );
}

const styles = {
  eyebrow: {
    color: "#5A5A5A",
    fontSize: "14px",
    fontWeight: "700" as const,
    lineHeight: "18px",
    margin: "0 0 6px 0",
  },
  heading: {
    color: "#141414",
    fontSize: "26px",
    fontWeight: "700" as const,
    lineHeight: "32px",
    letterSpacing: "-0.01em",
    margin: "0 0 12px 0",
  },
  bodyText: {
    color: "#3f3f46",
    fontSize: "15px",
    lineHeight: "24px",
    margin: "0 0 16px 0",
  },
  // Black in every client: white on it is 21:1, the lime 10.7:1.
  panel: {
    backgroundColor: "#000001",
    border: "2px solid #000001",
    padding: "20px 20px 8px 20px",
    margin: "8px 0 24px 0",
  },
  panelLabel: {
    color: "#2ECC40",
    fontSize: "14px",
    fontWeight: "700" as const,
    lineHeight: "18px",
    margin: "0 0 14px 0",
  },
  featureMarkerCell: {
    width: "26px",
    verticalAlign: "top" as const,
    paddingTop: "5px",
  },
  // A lime square drawn as a box, not a glyph, so no font can swap it.
  featureMarker: {
    width: "12px",
    height: "12px",
    lineHeight: "12px",
    fontSize: "1px",
    backgroundColor: "#2ECC40",
  },
  featureContent: {
    verticalAlign: "top" as const,
    paddingBottom: "14px",
  },
  featureTitle: {
    color: "#fffffe",
    fontSize: "15px",
    fontWeight: "700" as const,
    margin: "0 0 2px 0",
    lineHeight: "22px",
  },
  featureDesc: {
    color: "#D4D4D8",
    fontSize: "14px",
    lineHeight: "20px",
    margin: "0",
  },
  linksSection: {
    marginBottom: "0",
  },
  inlineLink: {
    color: "#2563eb",
    fontWeight: "600" as const,
    textDecoration: "underline",
  },
  ctaButton: {
    display: "inline-block" as const,
    backgroundColor: "#2ECC40",
    color: "#000001",
    padding: "14px 32px",
    fontSize: "14px",
    fontWeight: "700" as const,
    textDecoration: "none",
    border: "2px solid #000001",
  },
  divider: {
    borderTop: "2px solid #000001",
    margin: "24px 0",
  },
  signoff: {
    marginTop: "28px",
  },
  signoffName: {
    color: "#18181b",
    fontSize: "15px",
    fontWeight: "700" as const,
    margin: "0",
  },
} as const;

/** Preview props for React Email dev server. */
WelcomeEmail.PreviewProps = {
  userName: "Jordan",
  baseUrl: SITE_URL,
  side: "waiting",
} satisfies WelcomeEmailProps;

