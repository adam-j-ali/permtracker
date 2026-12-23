/**
 * Double opt-in confirmation for following an employer.
 *
 * Mirrors BulletinAlertConfirm: beyond the button, it shows the employer the
 * reader picked, by the name DOL prints, so a click on the wrong company is
 * visible before they confirm it. The name comes from our own records, never
 * from the form, so a stranger cannot put words in this email.
 */
import { Section, Text } from "react-email";
import { EmailButton, EmailLayout } from "./components";
import { SANS_STACK } from "./components/QueueStamp";
import { promiseOf, type FollowKind } from "../../convex/lib/followKinds";

export interface EmployerAlertConfirmProps {
  /** The employer as DOL prints it. */
  employerName: string;
  /** Absolute, purpose-scoped confirmation URL. */
  confirmUrl: string;
  /** Which size of follow the click confirms: bulk moves, or every case. The email must say which. */
  scope?: "group" | "each";
  /** What the click follows: an employer's PERM cases, a law firm, an employer's H-1B filings, or a court. */
  kind?: FollowKind;
  /**
   * Other employers the same click confirms, as they should read ("Acme Corp (every case)"): the ones asked for
   * inside this address's ten minutes after an earlier confirmation. Named above the button, because a click is
   * consent only for what the email said.
   */
  alsoEmployers?: readonly string[];
  /**
   * True when the subscriber also ticked the product-news box, so the same
   * confirm click opts them into that as well.
   *
   * A plain sentence, never a link and never a second button: like its two
   * siblings this email carries no onward links and everything on it is
   * subordinate to the confirm button. But the sentence has to be here,
   * because a click that confirms two things is only consent for the second if
   * the email said so.
   */
  includesNews?: boolean;
  /** Optional, default off: links already in inboxes predate it. */
  includesNewsletter?: boolean;
}

export function EmployerAlertConfirm({
  employerName,
  confirmUrl,
  scope = "group",
  kind = "employer",
  alsoEmployers = [],
  includesNews = false,
  includesNewsletter = false,
}: EmployerAlertConfirmProps) {
  const each = scope === "each";
  const firm = kind === "firm";
  const h1b = kind === "h1b";
  const court = kind === "court";
  return (
    <EmailLayout
      previewText={
        firm
          ? `Confirm to follow ${employerName}, and we’ll email you when DOL’s quarterly file adds PERM cases it filed.`
          : h1b
          ? `Confirm to follow H-1B filings by ${employerName}, and we’ll email you after a week it files new ones.`
          : court
          ? `Confirm to follow the ${employerName}, and we’ll email you when its cases waiting or its median wait move.`
          : each
          ? `Confirm to follow ${employerName}, and we’ll email you each time the status of one of its PERM cases changes.`
          : `Confirm to follow ${employerName}, and we’ll email you when DOL moves its PERM cases as a group.`
      }
      hideSettingsLink
      footerText={`This address was entered to follow ${kind === "court" ? "the " : ""}${employerName} on PERM Tracker. It isn’t confirmed yet.`}
    >
      <Section style={styles.stamp}>
        <Text className="em-text-secondary" style={styles.stampEyebrow}>{firm ? "Law firm to follow" : court ? "Court to follow" : "Employer to follow"}</Text>
        <Text className="em-text" style={styles.stampValue}>{employerName}</Text>
      </Section>

      {firm ? (
        <Text className="em-text-body" style={styles.body}>
          {`You asked to follow this law firm. ${promiseOf("firm", scope)}`}
        </Text>
      ) : h1b ? (
        <Text className="em-text-body" style={styles.body}>
          {`You asked to follow this employer’s H-1B filings. ${promiseOf("h1b", scope)}`}
        </Text>
      ) : court ? (
        <Text className="em-text-body" style={styles.body}>
          {`You asked to follow this court. ${promiseOf("court", scope)}`}
        </Text>
      ) : each ? (
        <Text className="em-text-body" style={styles.body}>
          You asked to follow this employer&rsquo;s PERM cases, case by case.
          Confirm and we&rsquo;ll email you each time the status of one of them
          changes: a certification, a denial, a request for information, a
          hold, a withdrawal or an appeal. We look for changes twice a day, so
          that&rsquo;s two emails a day at most, on days something changed.
        </Text>
      ) : (
        <Text className="em-text-body" style={styles.body}>
          You asked to follow this employer&rsquo;s PERM cases. Confirm and
          we&rsquo;ll email you when DOL puts five or more of them on hold or
          takes them off it in a day, or decides a batch of them well above its
          usual pace. Employer updates come at most twice a day.
        </Text>
      )}

      {alsoEmployers.length > 0 ? (
        <Text className="em-text-body" style={styles.body}>
          {`The same click also confirms your follow of ${alsoEmployers.join(", ")}.`}
        </Text>
      ) : null}

      {includesNews ? (
        <Text className="em-text-secondary" style={styles.newsNote}>
          You also asked for occasional product news. The same click confirms
          that.
        </Text>
      ) : null}
      {includesNewsletter ? (
        <Text className="em-text-secondary" style={styles.newsNote}>
          You also asked for the weekly digest. The
          same click confirms that.
        </Text>
      ) : null}

      <Section style={styles.cta}>
        <EmailButton href={confirmUrl} variant="primary">
          {firm ? "Follow this law firm" : h1b ? "Follow its H-1B filings" : court ? "Follow this court" : "Follow this employer"}
        </EmailButton>
      </Section>

      <Text className="em-text-secondary" style={styles.note}>
        If you didn&rsquo;t ask for this, ignore it. One reminder comes tomorrow, and nothing after that.
      </Text>
    </EmailLayout>
  );
}

const styles = {
  stamp: {
    marginBottom: "24px",
  },
  stampEyebrow: {
    fontFamily: SANS_STACK,
    color: "#5A5A5A",
    fontSize: "14px",
    margin: "0 0 4px 0",
  },
  stampValue: {
    fontFamily: SANS_STACK,
    color: "#1A1A1A",
    fontSize: "28px",
    fontWeight: 700,
    lineHeight: "34px",
    margin: 0,
  },
  body: {
    fontFamily: SANS_STACK,
    color: "#2A2A2A",
    fontSize: "16px",
    lineHeight: "26px",
    margin: "0 0 24px 0",
  },
  // Above the button, not below it: a reader who clicks straight away never
  // sees anything under the CTA, and this line has to be read before the click
  // rather than after it.
  newsNote: {
    fontFamily: SANS_STACK,
    color: "#5A5A5A",
    fontSize: "14px",
    lineHeight: "22px",
    margin: "0 0 24px 0",
  },
  cta: {
    marginBottom: "20px",
  },
  note: {
    fontFamily: SANS_STACK,
    color: "#5A5A5A",
    fontSize: "14px",
    lineHeight: "20px",
    margin: 0,
  },
} as const;
