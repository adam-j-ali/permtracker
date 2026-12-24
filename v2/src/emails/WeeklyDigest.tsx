/**
 * WeeklyDigest Email Template
 * Weekly case summary, sent every Monday morning.
 *
 * Features:
 * - Stats overview (active cases, overdue, urgent)
 * - Grouped deadline sections (overdue, next 7 days, days 8-14)
 * - Recent case activity feed
 * - A quiet week says nothing about being quiet: no "all clear" box, no "nothing is due" line. The tiles and the
 *   button show where things stand.
 *
 * Someone waiting on their own green card (a digest with `roads`) gets their journey instead: each road with the
 * step it's on and the week's moves, their deadlines only when they have some, and a button to their journey. The
 * case manager's email is held byte for byte by __tests__/weeklyDigestManagerUnchanged.test.tsx.
 *
 * Someone on either side who also takes the weekly bulletin digest gets that week's issue after their cases (`week`,
 * FoldedWeek below), so they get one email that week instead of a second on Tuesday.
 *
 * On a Monday with deadline reminders due they come first (`reminders`), instead of in an email of their own, and the
 * lists under them hold the rest.
 *
 * Urgency colors:
 * - overdue: #991B1B (dark red)
 * - urgent (1-7): #DC2626 (red)
 * - upcoming (8-14): #C2410C (orange)
 * - later (15+): #2563EB (blue)
 */

import { Text, Section, Link, Hr } from "react-email";
import * as React from "react";
import { EmailLayout } from "./components";
import { EmailKeepWhole } from "./components/EmailKeepWhole";
import type { DigestContent, DigestDeadline, DigestCaseUpdate, DigestRoad } from "../../convex/lib/digestHelpers";
import { digestStatusLine, formatRelativeDays, getUrgencyColor, roadMoveCount } from "../../convex/lib/digestHelpers";
import { digestItemWords } from "../../convex/lib/deadlineDigestWords";
import type { DeadlineDigestItem } from "../../convex/lib/reminderDigest";
import { MS_PER_DAY } from "../../convex/lib/time";
import { SITE_URL } from "../../convex/lib/links";
import { NOTIFICATION_SETTINGS_PATH } from "../../convex/lib/mailKinds";
import { urgencyHeadStyle, urgencyHeadText, urgencyRow, urgencyRowLast } from "./components/emailStyles";
import { caseInSentence } from "../../convex/lib/caseLabel";
import { dateLabel, type DigestData } from "../../convex/lib/newsletterCompose";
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

export interface WeeklyDigestProps {
  /** Complete digest content built by digestHelpers */
  digestContent: DigestContent;
  /** Base URL for the app */
  baseUrl?: string;
  /** URL to manage notification settings */
  settingsUrl?: string;
  /** One-click unsubscribe URL for the weekly case summary (omit to hide the link). */
  unsubscribeUrl?: string;
  /**
   * This week's bulletin digest, for someone who also takes it (convex/newsletter.ts foldFor): it follows their cases,
   * so they get one email that week. Absent, the email is exactly as before.
   */
  week?: DigestData;
  /** Today's deadline reminders (convex/deadlineDigest.ts), most urgent first. Absent, the email is exactly as before. */
  reminders?: DeadlineDigestItem[];
}

/**
 * Weekly digest email template.
 * Displays case deadlines, activity, and stats.
 */
export function WeeklyDigest({
  digestContent,
  baseUrl = SITE_URL,
  settingsUrl = `${SITE_URL}${NOTIFICATION_SETTINGS_PATH}`,
  unsubscribeUrl,
  week,
  reminders = [],
}: WeeklyDigestProps) {
  if (digestContent.roads) {
    return (
      <JourneyWeek
        digestContent={digestContent}
        roads={digestContent.roads}
        baseUrl={baseUrl}
        settingsUrl={settingsUrl}
        unsubscribeUrl={unsubscribeUrl}
        week={week}
        reminders={reminders}
      />
    );
  }
  const {
    userName,
    weekStartDate,
    weekEndDate,
    stats,
    recentCaseUpdates,
  } = digestContent;
  const updateTotal = Math.max(digestContent.recentCaseUpdateTotal ?? 0, recentCaseUpdates.length);

  const weekRange = `${shortDay(weekStartDate)} to ${shortDay(weekEndDate)}`;

  // Nothing to say, say nothing: a week with nothing overdue or due shows where things stand, never "all clear",
  // "nothing is due" or a preview of zeros.
  const statusLine = digestStatusLine({
    overdue: stats.overdueCount,
    thisWeek: digestContent.next7DaysDeadlines.length,
    nextWeek: digestContent.next14DaysDeadlines.length,
  });
  const previewText =
    reminders.length > 0
      ? digestItemWords(reminders).preview
      : stats.overdueCount + stats.urgentCount > 0
      ? `Your weekly case summary: ${stats.overdueCount} overdue, ${stats.urgentCount} due this week`
      : (statusLine ?? "Where your cases stand this week.");

  return (
    <EmailLayout previewText={previewText} settingsUrl={settingsUrl}>
      {/* Greeting */}
      <Section style={styles.greeting}>
        <Text className="em-text" style={styles.greetingText}>
          Hi {userName},
        </Text>
        <Text className="em-text-secondary" style={styles.weekRange}>
          Week of {weekRange}
        </Text>
        {statusLine && reminders.length === 0 ? (
          <Text className="em-text" style={styles.statusLine}>
            {statusLine}
          </Text>
        ) : null}
      </Section>

      <RemindersToday reminders={reminders} baseUrl={baseUrl} then={statusLine} />

      {/* Stats Summary */}
      <Section style={styles.statsContainer}>
        <table width="100%" cellPadding="0" cellSpacing="0" style={styles.statsTable}>
          <tbody>
            <tr>
              <td className="em-stat-cell" style={styles.statCell}>
                <Text className="em-stat-number" style={styles.statNumber}>{stats.totalActiveCases}</Text>
                <Text className="em-text-secondary" style={styles.statLabel}>Active cases</Text>
              </td>
              <td className="em-stat-cell" style={getStatCellStyle(stats.overdueCount > 0 ? "#991B1B" : undefined)}>
                <Text className="em-stat-number" style={styles.statNumber}>{stats.overdueCount}</Text>
                <Text className="em-text-secondary" style={styles.statLabel}>Overdue</Text>
              </td>
              <td className="em-stat-cell" style={getStatCellStyle(stats.urgentCount > 0 ? "#DC2626" : undefined)}>
                <Text className="em-stat-number" style={styles.statNumber}>{stats.urgentCount}</Text>
                <Text className="em-text-secondary" style={styles.statLabel}>This week</Text>
              </td>
              <td className="em-stat-cell" style={styles.statCell}>
                <Text className="em-stat-number" style={styles.statNumber}>{stats.unreadNotificationCount}</Text>
                <Text className="em-text-secondary" style={styles.statLabel}>Unread alerts</Text>
              </td>
            </tr>
          </tbody>
        </table>
      </Section>

      <DeadlineSections digestContent={digestContent} baseUrl={baseUrl} reminders={reminders} />

      <EmployersWeek lines={digestContent.employers} />

      {digestContent.nvc ? (
        <Section>
          <Text className="em-text" style={styles.sectionHeader}>
            At the National Visa Center
          </Text>
          <Text className="em-text" style={styles.roadMove}>
            {digestContent.nvc}{" "}
            <Link href={`${baseUrl}/cases?nvc=true`} className="em-link">
              See which cases
            </Link>
          </Text>
        </Section>
      ) : null}

      {/* Recent Activity */}
      {recentCaseUpdates.length > 0 && (
        <>
          <Hr className="em-divider" style={styles.divider} />
          <Section style={styles.activitySection}>
            <Text className="em-text" style={styles.activityHeader}>Recent activity</Text>
            {recentCaseUpdates.slice(0, 5).map((update) => (
              <ActivityRow
                key={`activity-${update.caseId}-${update.updatedAt}`}
                update={update}
                baseUrl={baseUrl}
              />
            ))}
            {updateTotal > 5 && (
              <Text className="em-text-muted" style={styles.moreActivity}>
                {`${updateTotal - 5} more ${updateTotal - 5 === 1 ? "update" : "updates"} this week, all in `}
                <Link href={`${baseUrl}/cases`} className="em-link">
                  your case list
                </Link>
                .
              </Text>
            )}
          </Section>
        </>
      )}

      {/* CTA */}
      <Section style={styles.ctaSection}>
        <Link href={`${baseUrl}/cases`} className="em-button-primary" style={styles.ctaButton}>
          View all cases
        </Link>
      </Section>

      {week ? <FoldedWeek d={week} settingsUrl={settingsUrl} /> : null}

      <UnsubscribeLine unsubscribeUrl={unsubscribeUrl} />
    </EmailLayout>
  );
}

/**
 * The weekly email for someone waiting on their own green card: each road first (the step it's on, the week's moves,
 * its page), then their deadlines only when they have some, then their journey. No case manager's tiles.
 */
function JourneyWeek({
  digestContent,
  roads,
  baseUrl,
  settingsUrl,
  unsubscribeUrl,
  week,
  reminders,
}: {
  digestContent: DigestContent;
  roads: DigestRoad[];
  baseUrl: string;
  settingsUrl: string;
  unsubscribeUrl?: string;
  week?: DigestData;
  reminders: DeadlineDigestItem[];
}) {
  const { userName } = digestContent;
  const moved = roadMoveCount(roads) > 0;
  const firstMoved = roads.find((r) => r.moves.length > 0);
  const previewText =
    reminders.length > 0
      ? digestItemWords(reminders).preview
      : firstMoved
        ? `${firstMoved.title}: ${firstMoved.moves[0]}`
        : "Where your journey stands.";
  const hasDeadlines =
    [...digestContent.overdueDeadlines, ...digestContent.next7DaysDeadlines, ...digestContent.next14DaysDeadlines].filter(notIn(reminders)).length > 0;

  return (
    <EmailLayout previewText={previewText} settingsUrl={settingsUrl}>
      <Section style={styles.greeting}>
        {/* No "Week of" line: the case manager's names the week ahead, and the moves here are the week just gone,
            each with its own day. */}
        <Text className="em-text" style={styles.greetingText}>
          Hi {userName},
        </Text>
        {/* Nothing to say, say nothing: a quiet week shows where things stand without saying it was quiet. */}
        {moved && reminders.length === 0 ? (
          <Text className="em-text" style={styles.statusLine}>
            Here&apos;s what moved this week.
          </Text>
        ) : null}
      </Section>

      <RemindersToday reminders={reminders} baseUrl={baseUrl} then={moved ? "Here's what moved this week." : null} />

      {roads.map((road) => (
        <Section key={road.href} className="em-card" style={styles.roadCard}>
          <Text className="em-text-body" style={styles.roadTitle}>
            <EmailKeepWhole>{road.title}</EmailKeepWhole>
          </Text>
          {road.step ? (
            <Text className="em-text" style={styles.roadStep}>
              <EmailKeepWhole>{road.step}</EmailKeepWhole>
            </Text>
          ) : null}
          {road.moves.map((move, i) => (
            <Text key={`${i}-${move}`} className="em-text" style={styles.roadMove}>
              <EmailKeepWhole>{move}</EmailKeepWhole>
            </Text>
          ))}
          {(road.employer ?? []).map((line, i) => (
            <Text key={`employer-${i}-${line}`} className="em-text-secondary" style={styles.roadEmployer}>
              <EmailKeepWhole>{line}</EmailKeepWhole>
            </Text>
          ))}
          {/* A TPS road's country this week (its re-registration window or its end), in the move's own ink. */}
          {(road.notes ?? []).map((line, i) => (
            <Text key={`note-${i}-${line}`} className="em-text" style={styles.roadMove}>
              <EmailKeepWhole>{line}</EmailKeepWhole>
            </Text>
          ))}
          <Link href={`${baseUrl}${road.href}`} className="em-link" style={styles.roadLink}>
            See every step
          </Link>
        </Section>
      ))}

      {hasDeadlines ? (
        <>
          <Text className="em-text" style={styles.sectionHeader}>
            Your deadlines
          </Text>
          <DeadlineSections digestContent={digestContent} baseUrl={baseUrl} reminders={reminders} />
        </>
      ) : null}

      <EmployersWeek lines={digestContent.employers} />

      <Section style={styles.ctaSection}>
        <Link href={`${baseUrl}/dashboard`} className="em-button-primary" style={styles.ctaButton}>
          Open your journey
        </Link>
      </Section>

      {week ? <FoldedWeek d={week} settingsUrl={settingsUrl} /> : null}

      <UnsubscribeLine unsubscribeUrl={unsubscribeUrl} />
    </EmailLayout>
  );
}

/**
 * The week's bulletin digest after a person's cases, for someone who takes it: the case they watch first when it
 * isn't one of their saved cases, then the news (rules that moved, notices, employer-wide moves), then the week's
 * figures (DOL's queue, a new bulletin's moves, a new USCIS quarter). The same parts the Tuesday digest is drawn
 * from (./components/WeekSections.tsx); a bulletin already reported says nothing here. Its way out is Settings, where
 * the account lists the digest beside its other subscriptions.
 */
function FoldedWeek({ d, settingsUrl }: { d: DigestData; settingsUrl: string }) {
  return (
    <>
      <Hr className="em-divider" style={styles.divider} />
      <Section>
        <Text className="em-text" style={styles.weekHeader}>
          The week in PERM and the visa bulletin
        </Text>
        <Text className="em-text-secondary" style={styles.weekRange}>
          {`From the record, the week of ${dateLabel(d.weekOf)}.`}
        </Text>
      </Section>
      {d.watchedCase ? <WatchedCaseSection watchedCase={d.watchedCase} /> : null}
      <RuleMovesSection d={d} />
      <NoticesSection d={d} />
      <EmployerMovesSection d={d} />
      <QueueSection d={d} />
      <BulletinSection d={d} newOnly />
      <UscisMonthSection d={d} />
      <UscisSection d={d} />
      <Text className="em-text-secondary" style={weekStyles.small}>
        Every figure here comes from DOL, USCIS, the State Department or the Federal Register, dated as they published
        it. We don&apos;t predict any of them.
      </Text>
      <Text className="em-text-muted" style={styles.weekWayOut}>
        It comes with this summary because you asked for the weekly digest. You can stop it in{" "}
        <Link href={settingsUrl} className="em-link" style={{ color: "#71717a", textDecoration: "underline" }}>
          your notification settings
        </Link>
        .
      </Text>
    </>
  );
}

/** A day as the email prints it in a short line, "Dec 14": the date's own calendar day. */
function shortDay(dateStr: string): string {
  const date = new Date(dateStr + "T00:00:00Z");
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** Whether a deadline isn't among today's reminders, which list it already. */
function notIn(reminders: readonly DeadlineDigestItem[]) {
  const key = (d: DigestDeadline) => `${d.caseId}|${d.deadlineType}|${d.deadlineDate}`;
  const listed = new Set(reminders.map(key));
  return (d: DigestDeadline) => !listed.has(key(d));
}

/**
 * Today's deadline reminders, before everything else, in the colour of the most urgent. The line that opens the week
 * (`then`) follows them, so it sits over the part it's about.
 */
function RemindersToday({ reminders, baseUrl, then }: { reminders: DeadlineDigestItem[]; baseUrl: string; then: string | null }) {
  const first = reminders[0];
  if (!first) return null;
  return (
    <>
      <Section style={styles.deadlineSection}>
        <Section className="em-banner" style={urgencyHeadStyle(getUrgencyColor(first.urgency))}>
          <Text className="em-text-white" style={urgencyHeadText}>
            {`Your reminders today (${reminders.length})`}
          </Text>
        </Section>
        {reminders.map((item, i) => (
          <DeadlineRow
            key={`today-${item.caseId}-${item.deadlineType}-${item.deadlineDate}`}
            deadline={item}
            baseUrl={baseUrl}
            last={i === reminders.length - 1}
          />
        ))}
      </Section>
      {then ? (
        <Text className="em-text" style={{ ...styles.statusLine, margin: "0 0 16px" }}>
          {then}
        </Text>
      ) : null}
    </>
  );
}

/**
 * Deadlines by urgency: the banner's colour carries it, the label is plain words. A band with none is left out. Under
 * today's reminders each band holds the rest, and says "also".
 */
function DeadlineSections({ digestContent, baseUrl, reminders }: { digestContent: DigestContent; baseUrl: string; reminders: DeadlineDigestItem[] }) {
  const rest = notIn(reminders);
  const label = (words: string) => (reminders.length > 0 ? `Also ${words.toLowerCase()}` : words);
  const overdueDeadlines = digestContent.overdueDeadlines.filter(rest);
  const next7DaysDeadlines = digestContent.next7DaysDeadlines.filter(rest);
  const next14DaysDeadlines = digestContent.next14DaysDeadlines.filter(rest);
  return (
    <>
      {([
        { key: "overdue", label: label("Overdue"), color: "#991B1B", list: overdueDeadlines },
        { key: "week", label: label("This week"), color: "#DC2626", list: next7DaysDeadlines },
        { key: "next", label: label("Next week"), color: "#C2410C", list: next14DaysDeadlines },
      ] as const).map(({ key, label: words, color, list }) =>
        list.length === 0 ? null : (
          <Section key={key} style={styles.deadlineSection}>
            <Section className="em-banner" style={urgencyHeadStyle(color)}>
              <Text className="em-text-white" style={urgencyHeadText}>
                {`${words} (${list.length})`}
              </Text>
            </Section>
            {list.map((deadline, i) => (
              <DeadlineRow
                key={`${key}-${deadline.caseId}-${deadline.deadlineType}`}
                deadline={deadline}
                baseUrl={baseUrl}
                last={i === list.length - 1}
              />
            ))}
          </Section>
        ),
      )}
    </>
  );
}

/** What DOL did this week with the employers they follow or manage cases for (convex/lib/employerWeek.ts). */
function EmployersWeek({ lines }: { lines?: string[] }) {
  if (!lines?.length) return null;
  return (
    <Section>
      <Text className="em-text" style={styles.sectionHeader}>
        Your employers this week
      </Text>
      {lines.map((line) => (
        <Text key={line} className="em-text" style={styles.roadMove}>
          <EmailKeepWhole>{line}</EmailKeepWhole>
        </Text>
      ))}
    </Section>
  );
}

/** The weekly email's one-click way out, when the link could be signed. */
function UnsubscribeLine({ unsubscribeUrl }: { unsubscribeUrl?: string }) {
  if (!unsubscribeUrl) return null;
  return (
    <Section style={{ textAlign: "center" as const, marginTop: "12px", paddingTop: "8px" }}>
      <Text className="em-text-muted" style={{ color: "#71717a", fontSize: "14px", lineHeight: "21px", margin: "0" }}>
        You get this weekly case summary because it&#39;s on in your settings.{" "}
        <Link href={unsubscribeUrl} className="em-link" style={{ color: "#71717a", textDecoration: "underline" }}>
          Unsubscribe from weekly summaries
        </Link>
      </Text>
    </Section>
  );
}

/**
 * Deadline row component.
 */
function DeadlineRow({
  deadline,
  baseUrl,
  last,
}: {
  deadline: DigestDeadline & { note?: string };
  baseUrl: string;
  last: boolean;
}) {
  return (
    <Section className="em-deadline-row" style={last ? { ...urgencyRow, ...urgencyRowLast } : urgencyRow}>
      <table width="100%" cellPadding="0" cellSpacing="0">
        <tbody>
          <tr>
            <td style={styles.deadlineContent}>
              <Text className="em-text" style={styles.deadlineCaseName}>
                {caseInSentence(deadline, "Your case")}
              </Text>
              <Text className="em-text-secondary" style={styles.deadlineType}>
                {deadline.deadlineType}
              </Text>
              {deadline.note ? (
                <Text className="em-text-secondary" style={styles.deadlineNote}>
                  {deadline.note}
                </Text>
              ) : null}
            </td>
            <td style={styles.deadlineDateCell}>
              <Text className="em-text" style={styles.deadlineDate}>
                {shortDay(deadline.deadlineDate)}
              </Text>
              <Text className={deadline.urgency === 'overdue' || deadline.urgency === 'urgent' ? 'em-days-overdue' : 'em-days-warning'} style={getDeadlineDaysStyle(deadline.urgency)}>
                {formatRelativeDays(deadline.daysUntil)}
              </Text>
            </td>
            <td style={styles.deadlineAction}>
              <Link
                href={`${baseUrl}/cases/${deadline.caseId}`}
                className="em-link-blue"
                style={styles.viewLink}
              >
                View
              </Link>
            </td>
          </tr>
        </tbody>
      </table>
    </Section>
  );
}

/**
 * Activity row component.
 */
function ActivityRow({
  update,
  baseUrl: _baseUrl,
}: {
  update: DigestCaseUpdate;
  baseUrl: string;
}) {
  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const days = Math.floor(diff / MS_PER_DAY);

    if (days === 0) return "Today";
    if (days === 1) return "Yesterday";
    return `${days} days ago`;
  };

  return (
    <Section className="em-activity-row" style={styles.activityRow}>
      <table width="100%" cellPadding="0" cellSpacing="0">
        <tbody>
          <tr>
            <td style={styles.activityContent}>
              <Text className="em-text" style={styles.activityCase}>
                {caseInSentence(update, "Your case")}
              </Text>
              <Text className="em-text-secondary" style={styles.activityChange}>
                {update.changeDescription}
              </Text>
            </td>
            <td style={styles.activityTime}>
              <Text className="em-text-muted" style={styles.activityTimeText}>
                {formatTime(update.updatedAt)}
              </Text>
            </td>
          </tr>
        </tbody>
      </table>
    </Section>
  );
}

/**
 * Get stat cell style with optional highlight color.
 */
function getStatCellStyle(highlightColor?: string): React.CSSProperties {
  return {
    ...styles.statCell,
    backgroundColor: highlightColor ? `${highlightColor}15` : undefined,
    borderBottom: highlightColor ? `3px solid ${highlightColor}` : "3px solid #e4e4e7",
  };
}

/**
 * Get deadline header style with urgency color.
 */
/**
 * Get deadline days style based on urgency.
 */
function getDeadlineDaysStyle(
  urgency: DigestDeadline["urgency"]
): React.CSSProperties {
  const colorMap = {
    overdue: "#991B1B",
    urgent: "#DC2626",
    upcoming: "#C2410C",
    later: "#2563EB",
  };

  return {
    ...styles.deadlineDays,
    color: colorMap[urgency],
  };
}

/**
 * Inline styles for email client compatibility.
 */
const styles = {
  greeting: {
    marginBottom: "24px",
  },
  greetingText: {
    color: "#18181b",
    fontSize: "20px",
    fontWeight: "700" as const,
    margin: "0 0 4px 0",
  },
  weekRange: {
    color: "#71717a",
    fontSize: "14px",
    fontWeight: "500" as const,
    margin: "0",
  },
  statusLine: {
    color: "#18181b",
    fontSize: "17px",
    fontWeight: "700" as const,
    lineHeight: "1.4",
    margin: "14px 0 0",
  },
  statsContainer: {
    marginBottom: "24px",
  },
  statsTable: {
    width: "100%",
    borderCollapse: "collapse" as const,
    border: "2px solid #000001",
  },
  statCell: {
    padding: "16px 12px",
    textAlign: "center" as const,
    backgroundColor: "#fafafa",
    borderRight: "2px solid #e4e4e7",
    borderBottom: "2px solid #e4e4e7",
    verticalAlign: "top" as const,
  },
  statNumber: {
    color: "#18181b",
    fontSize: "24px",
    fontWeight: "800" as const,
    margin: "0 0 4px 0",
    lineHeight: "1",
  },
  statLabel: {
    color: "#71717a",
    fontSize: "14px",
    fontWeight: "600" as const,
    margin: "0",
  },
  deadlineSection: {
    marginBottom: "24px",
  },
  deadlineContent: {
    verticalAlign: "top" as const,
    paddingRight: "12px",
  },
  deadlineCaseName: {
    color: "#18181b",
    fontSize: "14px",
    fontWeight: "600" as const,
    margin: "0 0 2px 0",
  },
  deadlineType: {
    color: "#71717a",
    fontSize: "14px",
    margin: "0",
  },
  deadlineNote: {
    color: "#52525b",
    fontSize: "14px",
    lineHeight: "20px",
    margin: "4px 0 0 0",
  },
  deadlineDateCell: {
    textAlign: "right" as const,
    verticalAlign: "top" as const,
    paddingRight: "12px",
  },
  deadlineDate: {
    color: "#18181b",
    fontSize: "14px",
    fontWeight: "600" as const,
    margin: "0 0 2px 0",
  },
  deadlineDays: {
    fontSize: "14px",
    fontWeight: "700" as const,
    margin: "0",
  },
  deadlineAction: {
    verticalAlign: "middle" as const,
    textAlign: "right" as const,
    width: "50px",
  },
  viewLink: {
    color: "#2563eb",
    fontSize: "14px",
    fontWeight: "600" as const,
    textDecoration: "underline",
  },
  divider: {
    borderTop: "2px solid #e4e4e7",
    margin: "24px 0",
  },
  activitySection: {
    marginBottom: "24px",
  },
  activityHeader: {
    color: "#18181b",
    fontSize: "16px",
    fontWeight: "700" as const,
    margin: "0 0 16px 0",
  },
  activityRow: {
    padding: "10px 0",
    borderBottom: "1px solid #e4e4e7",
  },
  activityContent: {
    verticalAlign: "top" as const,
  },
  activityCase: {
    color: "#18181b",
    fontSize: "14px",
    fontWeight: "500" as const,
    margin: "0 0 2px 0",
  },
  activityChange: {
    color: "#71717a",
    fontSize: "14px",
    margin: "0",
  },
  activityTime: {
    textAlign: "right" as const,
    verticalAlign: "top" as const,
  },
  activityTimeText: {
    // 4.8:1 on white; #a1a1aa was 2.6:1, under WCAG AA's 4.5:1 for text.
    color: "#71717a",
    fontSize: "14px",
    margin: "0",
  },
  moreActivity: {
    color: "#71717a",
    fontSize: "14px",
    fontStyle: "italic" as const,
    margin: "12px 0 0 0",
  },
  roadCard: {
    backgroundColor: "#fafafa",
    border: "2px solid #000001",
    padding: "16px 18px 4px",
    marginBottom: "16px",
  },
  roadTitle: {
    color: "#52525b",
    fontSize: "14px",
    fontWeight: "700" as const,
    lineHeight: "20px",
    margin: "0 0 4px 0",
  },
  roadStep: {
    color: "#18181b",
    fontSize: "22px",
    fontWeight: "800" as const,
    lineHeight: "28px",
    margin: "0 0 10px 0",
  },
  roadMove: {
    color: "#18181b",
    fontSize: "15px",
    lineHeight: "22px",
    margin: "0 0 6px 0",
  },
  // The employer's week under the road's own moves: the same size, in the secondary ink (#52525b, 7.7:1 on white).
  roadEmployer: {
    color: "#52525b",
    fontSize: "15px",
    lineHeight: "22px",
    margin: "0 0 6px 0",
  },
  roadLink: {
    display: "inline-block",
    color: "#18181b",
    fontSize: "14px",
    fontWeight: "700" as const,
    lineHeight: "20px",
    padding: "12px 0",
    textDecoration: "underline",
  },
  sectionHeader: {
    color: "#18181b",
    fontSize: "16px",
    fontWeight: "700" as const,
    margin: "24px 0 12px 0",
  },
  weekHeader: {
    color: "#18181b",
    fontSize: "18px",
    fontWeight: "700" as const,
    margin: "0 0 4px 0",
  },
  weekWayOut: {
    color: "#71717a",
    fontSize: "14px",
    lineHeight: "21px",
    margin: "16px 0 0",
  },
  ctaSection: {
    textAlign: "center" as const,
    marginTop: "24px",
  },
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
} as const;

