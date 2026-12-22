/**
 * The weekly digest, HTML part, as a subscriber without an account gets it on Tuesday.
 *
 * Rendered from the same DigestData the plain-text part is composed from
 * (convex/lib/newsletterCompose.ts), section for section, so the two never
 * disagree. Facts with their dates; a section with nothing to say is left
 * out. The footer link is the preference center, purpose-scoped per
 * recipient, which is OFF-only by design.
 *
 * The sections are shared parts (./components/WeekSections.tsx): an account
 * holder's Monday summary folds the same issue in after their cases, from the
 * same parts. __tests__/bulletinWeeklyUnchanged.test.tsx holds this email
 * byte for byte.
 *
 * ## Shape
 *
 * - **The recipient's case first**, when they watch one. It is the only line
 *   in the email that is theirs, so it goes above everything that is
 *   everyone's. The stored issue never carries it; `sendBatch` adds it per
 *   recipient.
 * - **One figure per fact.** The frontier month is the signature stamp
 *   (`QueueStamp`, lime, one per email), the bulletin's three counts stand as
 *   three numbers with their labels under them, and the queue's two counts sit
 *   in a `FigureTable` with their provenance line. All tables, all inline
 *   styles: no images, no flex, no grid, nothing an email client drops.
 * - **Two doors at the foot**, the same pair as the homepage: check a case,
 *   or start tracking a caseload. A reader who came for the numbers leaves
 *   with the one thing to do next.
 */
import { Section, Text } from "react-email";

import type { DigestData } from "../../convex/lib/newsletterCompose";
import { CHECK_CASE_URL, dateLabel, SIGNUP_URL } from "../../convex/lib/newsletterCompose";
import { EmailButton, EmailLayout, SANS_STACK } from "./components";
import {
  BulletinSection,
  EmployerMovesSection,
  NoticesSection,
  QueueSection,
  RuleMovesSection,
  UscisMonthSection,
  UscisSection,
  WatchedCaseSection,
  weekStyles,
} from "./components/WeekSections";
import { SITE_URL } from "../../convex/lib/links";

export function BulletinWeekly(d: DigestData) {
  const site = SITE_URL;
  return (
    <EmailLayout
      previewText={`The week of ${dateLabel(d.weekOf)} in PERM and the visa bulletin.`}
      settingsUrl={d.prefsUrl ?? `${site}/email-preferences`}
      settingsLabel="Email preferences"
      footerText="You asked for this digest on an alert form and confirmed it. Every figure is DOL's, USCIS's, the State Department's or the Federal Register's, dated as they published it."
    >
      {d.watchedCase ? <WatchedCaseSection watchedCase={d.watchedCase} /> : null}

      <Text className="em-text-body" style={weekStyles.p}>
        The week of {dateLabel(d.weekOf)}, from the record.
      </Text>

      <QueueSection d={d} />
      <BulletinSection d={d} />
      <UscisMonthSection d={d} />
      <UscisSection d={d} />
      <EmployerMovesSection d={d} />
      <RuleMovesSection d={d} />
      <NoticesSection d={d} />

      <Section style={styles.doors}>
        <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0}>
          <tbody>
            <tr>
              <td style={styles.door}>
                <EmailButton href={CHECK_CASE_URL} variant="primary">
                  Check a case
                </EmailButton>
                <Text className="em-text-secondary" style={styles.doorNote}>
                  Any PERM, wage-request, LCA, H-2A or H-2B number, live from DOL.
                </Text>
              </td>
              <td style={styles.doorLast}>
                <EmailButton href={SIGNUP_URL} variant="outline">
                  Track your case
                </EmailButton>
                <Text className="em-text-secondary" style={styles.doorNote}>
                  Free: follow your own green card step by step, or keep your clients’ cases and deadlines.
                </Text>
              </td>
            </tr>
          </tbody>
        </table>
      </Section>

      <Text className="em-text-secondary" style={weekStyles.small}>
        Nothing above is predicted.
      </Text>
    </EmailLayout>
  );
}

const styles = {
  doors: {
    borderTop: "1px solid #D9D9D9",
    paddingTop: "24px",
    marginTop: "32px",
  },
  door: {
    paddingRight: "10px",
    verticalAlign: "top" as const,
    width: "50%",
  },
  doorLast: {
    paddingLeft: "10px",
    verticalAlign: "top" as const,
    width: "50%",
  },
  doorNote: {
    fontFamily: SANS_STACK,
    color: "#5A5A5A",
    fontSize: "14px",
    lineHeight: "20px",
    margin: "8px 0 0",
  },
} as const;

export default BulletinWeekly;
