/**
 * The welcome, sent after signup (post-verification / OAuth completion), in the words of the side the account picked:
 * someone waiting on their own green card, or someone managing cases.
 *
 * It opens on the account being ready, with the one thing to do first, then what that gets them and where to look. The
 * review ask is five numbered boxes (RatingRow), each opening the form with its score picked and the source
 * "welcome-email" kept with the review. It's signed by the team, like the articles' bylines.
 */
import { Link, Section, Text } from "react-email";

import { EmailKeepWhole } from "./components/EmailKeepWhole";
import { EmailLayout, LineLink, MainButton, Para, PartTitle, SignOff, SANS_STACK, type EmailPicture } from "./components";
import { RatingRow } from "./components/RatingRow";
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
    { title: "An email the day it changes", desc: "When DOL or USCIS updates your case, or the visa bulletin moves for your line" },
    { title: "When you'll likely hear", desc: "A likely date for your PERM, and how many cases are ahead of yours" },
    { title: "What comes next", desc: "Every step from the wage request to the card, with the likely month of each one still ahead" },
    { title: "People like you", desc: "How many who filed in your month have their answer, from DOL's files and the timelines people share" },
  ],
  managing: [
    { title: "Every deadline, worked out", desc: "Wage expiration, the recruitment clocks, the ETA 9089 filing window and the I-140 cutoff" },
    { title: "Past the PERM, to the green card", desc: "The I-485 or the consulate, the work permit and the card, with an email when the case's visa bulletin line moves" },
    { title: "Job descriptions you can reuse", desc: "Pull a job description from an earlier case into a new one" },
    { title: "An assistant for your caseload", desc: "Ask it to review your cases and point out what needs attention" },
  ],
};

const WORDS: Record<Side, { preview: string; lead: string; cta: string; ctaPath: string; picture: EmailPicture }> = {
  waiting: {
    preview: "Add your case number once, and we'll email you the day it changes.",
    lead: "Add your DOL case number or a USCIS receipt number, once. We'll watch it for you, so you can stop checking.",
    cta: "Open your journey",
    ctaPath: "/dashboard",
    picture: "signpost",
  },
  managing: {
    preview: "Enter a case's dates once, and every deadline is worked out for you.",
    lead: "Enter a case's dates once, PERM or family-based, and every deadline is worked out, with a reminder before each one. Its USCIS receipts sit beside it, with an alert one click away.",
    cta: "Create your first case",
    ctaPath: "/cases/new",
    picture: "folder",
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
      hero={{ title: `Hi ${userName}, your account is ready.`, line: "Welcome to PERM Tracker", tint: "lime", picture: w.picture }}
    >
      <Para>{w.lead}</Para>
      <MainButton href={`${baseUrl}${w.ctaPath}`}>{w.cta}</MainButton>

      <Section style={styles.panel}>
        <Text style={styles.panelTitle}>What you get</Text>
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0}>
          <tbody>
            {FEATURES[side].map((f) => (
              <tr key={f.title}>
                <td style={styles.markCell}>
                  <div style={styles.mark}>&nbsp;</div>
                </td>
                <td style={styles.feature}>
                  <Text style={styles.featureTitle}>
                    <EmailKeepWhole>{f.title}</EmailKeepWhole>
                  </Text>
                  <Text style={styles.featureBody}>
                    <EmailKeepWhole>{f.desc}</EmailKeepWhole>
                  </Text>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      {side === "waiting" ? (
        <>
          <PartTitle>No case number to hand?</PartTitle>
          <LineLink href={`${baseUrl}/guides/find-your-dol-case-number`}>Find it by your employer’s name</LineLink>
          <LineLink href={`${baseUrl}/guides/getting-started#your-green-card`}>See what your green card home shows</LineLink>
        </>
      ) : (
        <>
          <PartTitle>Good places to start</PartTitle>
          <LineLink href={`${baseUrl}/guides/getting-started`}>Getting started with a first case</LineLink>
          <LineLink href={`${baseUrl}/guides/ultimate-perm-guide-2026`}>The PERM guide for 2026</LineLink>
          <Para>
            Waiting on a case of your own?{" "}
            <Link href={`${baseUrl}/perm-case-status`} className="em-link-strong" style={styles.inlineLink}>
              PERM case status
            </Link>{" "}
            reads your DOL case number, and the{" "}
            <Link href={`${baseUrl}/uscis-case-status`} className="em-link-strong" style={styles.inlineLink}>
              USCIS case status page
            </Link>{" "}
            reads its receipt number, with an email when either changes.
          </Para>
        </>
      )}

      {/* The review ask: five boxes, each opening the review form with that score picked. */}
      <RatingRow
        question="How would you rate PERM Tracker so far?"
        baseUrl={reviewUrl ?? `${baseUrl}/reviews?from=welcome-email#write`}
        lowLabel="Not good"
        highLabel="Very good"
        hint="Or reply to this email. We read every message."
      />
      <SignOff />
    </EmailLayout>
  );
}

const styles = {
  // Black in every client: white on it is 21:1, the lime 10.7:1.
  panel: { backgroundColor: "#000001", border: "2px solid #000001", padding: "20px 18px 6px 18px", margin: "8px 0 24px 0" },
  panelTitle: { fontFamily: SANS_STACK, color: "#2ECC40", fontSize: "18px", fontWeight: 700 as const, lineHeight: "24px", margin: "0 0 12px 0" },
  markCell: { width: "24px", verticalAlign: "top" as const, paddingTop: "6px" },
  // A lime square drawn as a box, not a glyph, so no font can swap it.
  mark: { width: "12px", height: "12px", lineHeight: "12px", fontSize: "1px", backgroundColor: "#2ECC40" },
  feature: { verticalAlign: "top" as const, paddingBottom: "14px" },
  featureTitle: { fontFamily: SANS_STACK, color: "#fffffe", fontSize: "16px", fontWeight: 700 as const, lineHeight: "24px", margin: 0 },
  featureBody: { fontFamily: SANS_STACK, color: "#D4D4D8", fontSize: "16px", lineHeight: "24px", margin: 0 },
  inlineLink: { color: "#000001", fontWeight: 600 as const, textDecorationLine: "underline" as const },
} as const;

/** Preview props for React Email dev server. */
WelcomeEmail.PreviewProps = {
  userName: "Jordan",
  baseUrl: SITE_URL,
  side: "waiting",
} satisfies WelcomeEmailProps;

