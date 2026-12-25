/**
 * The weekly digest's sections, one part each, shared by the two emails that carry them: the Tuesday digest a
 * subscriber without an account gets (BulletinWeekly.tsx, in its own order) and the account holder's Monday summary,
 * which folds the same issue in after their cases (WeeklyDigest.tsx, `FoldedWeek`). One part per section, so the two
 * can't word a figure two ways. Facts with their dates; a section with nothing to say renders nothing.
 */
import { Link, Section, Text } from "react-email";

import type { DigestData, WatchedCase } from "../../../convex/lib/newsletterCompose";
import {
  dateLabel,
  monthLabel,
  monthsLabel,
  USCIS_MONTH_PATH,
  uscisIsNews,
  uscisMonthIsNews,
  uscisMonthSentences,
  watchedCaseNext,
} from "../../../convex/lib/newsletterCompose";
import { formatInt } from "../../../convex/lib/format";
import { SITE_URL } from "../../../convex/lib/links";
import { EmailButton } from "./EmailButton";
import { FigureTable } from "./FigureTable";
import { MONO_STACK, QueueStamp, SANS_STACK } from "./QueueStamp";

const site = SITE_URL;

/** The reader's own watched case: the only part that is theirs, so it goes first. */
export function WatchedCaseSection({ watchedCase }: { watchedCase: WatchedCase }) {
  const next = watchedCaseNext(watchedCase);
  return (
    <Section style={weekStyles.yours}>
      <Text className="em-text-secondary" style={{ ...weekStyles.eyebrow, marginTop: 0 }}>
        Your case
      </Text>
      <Text className="em-text" style={weekStyles.caseNumber}>
        {watchedCase.caseNumber}
      </Text>
      <Text className="em-text-body" style={weekStyles.p}>
        {watchedCase.status
          ? `Status when we last checked it for you: ${watchedCase.status}.`
          : "We haven't recorded a status for it yet."}
      </Text>
      {next ? (
        <Text className="em-text-body" style={weekStyles.p}>
          {next}
        </Text>
      ) : null}
      <EmailButton href={watchedCase.url} variant="outline">
        Check it live
      </EmailButton>
    </Section>
  );
}

/** DOL's queue: the month analyst review is deciding, the average and the pending count. */
export function QueueSection({ d }: { d: DigestData }) {
  const queueRows = [
    ...(d.averageDays !== null ? [{ label: "Average days to a determination", value: formatInt(d.averageDays) }] : []),
    ...(d.pendingCases !== null ? [{ label: "Pending PERM cases in the live record", value: formatInt(d.pendingCases) }] : []),
  ];
  if (!d.frontierMonth && queueRows.length === 0) return null;
  return (
    <Section>
      <Text className="em-text-secondary" style={weekStyles.eyebrow}>
        DOL&apos;s queue
      </Text>
      {d.frontierMonth ? (
        <QueueStamp eyebrow="DOL's analysts are deciding cases filed in" month={monthLabel(d.frontierMonth)}>
          {d.dolAsOf ? `From DOL's page dated ${dateLabel(d.dolAsOf)}.` : null}
        </QueueStamp>
      ) : null}
      {queueRows.length > 0 ? (
        <FigureTable
          heading="The queue in numbers"
          rows={queueRows}
          provenance={
            d.dolAsOf
              ? `DOL's processing-times page as of ${dateLabel(d.dolAsOf)}. The live record as of the week of ${dateLabel(d.weekOf)}.`
              : `The live record as of the week of ${dateLabel(d.weekOf)}.`
          }
        />
      ) : null}
      <Text className="em-text-secondary" style={weekStyles.small}>
        <Link href={`${site}/perm-queue#wait`} className="em-link" style={weekStyles.link}>
          Processing times
        </Link>
      </Text>
    </Section>
  );
}

/**
 * The newest visa bulletin's moves. A bulletin an earlier issue already carried is left out, Monday and Tuesday alike:
 * nothing to say, say nothing. (`newOnly` is kept for callers; both read the same rule now.)
 */
export function BulletinSection({ d }: { d: DigestData; newOnly?: boolean }) {
  if (!d.bulletinMonth || !d.bulletinMoves || d.bulletinRepeat) return null;
  return (
    <Section>
      <Text className="em-text-secondary" style={weekStyles.eyebrow}>
        The {monthLabel(d.bulletinMonth)} visa bulletin
      </Text>
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} style={weekStyles.figures}>
        <tbody>
          <tr>
            <td className="em-stat-cell" style={weekStyles.figureCell}>
              <Text className="em-stat-number" style={weekStyles.figureValue}>
                {d.bulletinMoves.advanced}
              </Text>
              <Text className="em-text-secondary" style={weekStyles.figureLabel}>
                advanced
              </Text>
            </td>
            <td className="em-stat-cell" style={weekStyles.figureCell}>
              <Text className="em-stat-number" style={weekStyles.figureValue}>
                {d.bulletinMoves.held}
              </Text>
              <Text className="em-text-secondary" style={weekStyles.figureLabel}>
                unchanged
              </Text>
            </td>
            <td className="em-stat-cell" style={weekStyles.figureCellLast}>
              <Text className="em-stat-number" style={weekStyles.figureValue}>
                {d.bulletinMoves.retrogressed}
              </Text>
              <Text className="em-text-secondary" style={weekStyles.figureLabel}>
                went backwards
              </Text>
            </td>
          </tr>
        </tbody>
      </table>
      <Text className="em-text-secondary" style={weekStyles.small}>
        Final action dates in {d.bulletinMoves.total} category and country cells, compared with the bulletin before it.{" "}
        <Link href={`${site}/visa-bulletin/${d.bulletinMonth}`} className="em-link" style={weekStyles.link}>
          Every cutoff and what moved
        </Link>
      </Text>
    </Section>
  );
}

/** USCIS's monthly report to Congress, the week a month first lands. */
export function UscisMonthSection({ d }: { d: DigestData }) {
  if (!d.uscisMonth || !uscisMonthIsNews(d)) return null;
  return (
    <Section>
      <Text className="em-text-secondary" style={weekStyles.eyebrow}>
        USCIS&apos;s report for {monthLabel(d.uscisMonth.month)}
      </Text>
      <Text className="em-text" style={weekStyles.p}>
        {uscisMonthSentences(d.uscisMonth).join(" ")}
      </Text>
      <Text className="em-text-secondary" style={weekStyles.small}>
        <Link href={`${site}${USCIS_MONTH_PATH}`} className="em-link" style={weekStyles.link}>
          Every month since the report began
        </Link>
      </Text>
    </Section>
  );
}

/** USCIS's quarterly medians, the week a quarter first lands. */
export function UscisSection({ d }: { d: DigestData }) {
  if (!uscisIsNews(d)) return null;
  return (
    <Section>
      <Text className="em-text-secondary" style={weekStyles.eyebrow}>
        USCIS&apos;s quarterly medians, {d.uscisQuarter}
      </Text>
      <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} style={weekStyles.figures}>
        <tbody>
          <tr>
            {(d.uscisMedians ?? []).map((m, i, arr) => (
              <td key={m.form} className="em-stat-cell" style={i === arr.length - 1 ? weekStyles.figureCellLast : weekStyles.figureCell}>
                <Text className="em-stat-number" style={weekStyles.figureValue}>
                  {monthsLabel(m.medianMonths)}
                </Text>
                <Text className="em-text-secondary" style={weekStyles.figureLabel}>
                  {`${m.label}, months`}
                </Text>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      <Text className="em-text-secondary" style={weekStyles.small}>
        Median months to a decision in the quarter, from USCIS&apos;s own workbook. The 80% figure on USCIS&apos;s processing-times page is a different measure.{" "}
        <Link href={`${site}/uscis-processing-times`} className="em-link" style={weekStyles.link}>
          Every form
        </Link>
      </Text>
    </Section>
  );
}

/** The week's employer-wide moves: who acted, never why. */
export function EmployerMovesSection({ d }: { d: DigestData }) {
  if ((d.employerMoves?.length ?? 0) === 0) return null;
  return (
    <Section>
      <Text className="em-text-secondary" style={weekStyles.eyebrow}>
        Employer-wide moves this week
      </Text>
      {(d.employerMoves ?? []).map((m) => (
        <Text key={`${m.name}-${m.date}-${m.sentence}`} className="em-text-body" style={weekStyles.p}>
          {m.url ? (
            <Link href={m.url} className="em-link" style={weekStyles.link}>
              {m.name}
            </Link>
          ) : (
            m.name
          )}
          {`: ${m.sentence} (recorded ${dateLabel(m.date)}).`}
        </Text>
      ))}
      <Text className="em-text-secondary" style={weekStyles.small}>
        DOL gives no reason for a hold or a batch, and neither do we.{" "}
        <Link href={`${site}/perm-employers/under-review`} className="em-link" style={weekStyles.link}>
          Every employer, and following one
        </Link>
      </Text>
    </Section>
  );
}

/** The steps rules took this week. */
export function RuleMovesSection({ d }: { d: DigestData }) {
  if ((d.ruleMoves?.length ?? 0) === 0) return null;
  return (
    <Section>
      <Text className="em-text-secondary" style={weekStyles.eyebrow}>
        Rules that moved this week
      </Text>
      {(d.ruleMoves ?? []).map((m) => (
        <Text key={`${m.rin}-${m.date}-${m.sentence}`} className="em-text-body" style={weekStyles.p}>
          {`${m.sentence} `}
          <Link href={m.url} className="em-link" style={weekStyles.link}>
            On the record
          </Link>
        </Text>
      ))}
      <Text className="em-text-secondary" style={weekStyles.small}>
        <Link href={`${site}/policy-changes#pipeline`} className="em-link" style={weekStyles.link}>
          Every rule on its way, step by step
        </Link>
      </Text>
    </Section>
  );
}

/** The week's Federal Register documents. */
export function NoticesSection({ d }: { d: DigestData }) {
  if (d.notices.length === 0) return null;
  return (
    <Section>
      <Text className="em-text-secondary" style={weekStyles.eyebrow}>
        On the record this week
      </Text>
      {d.notices.map((n) => (
        <Text key={n.url} className="em-text-body" style={weekStyles.p}>
          {dateLabel(n.publicationDate)}, {n.type}:{" "}
          <Link href={n.url} className="em-link" style={weekStyles.link}>
            {n.title}
          </Link>
        </Text>
      ))}
      <Text className="em-text-secondary" style={weekStyles.small}>
        <Link href={`${site}/policy-changes`} className="em-link" style={weekStyles.link}>
          All notices
        </Link>
      </Text>
    </Section>
  );
}

export const weekStyles = {
  eyebrow: {
    fontFamily: SANS_STACK,
    color: "#5A5A5A",
    fontSize: "14px",
    fontWeight: 700 as const,
    lineHeight: "20px",
    margin: "28px 0 8px",
  },
  p: {
    fontFamily: SANS_STACK,
    color: "#2A2A2A",
    fontSize: "16px",
    lineHeight: "24px",
    margin: "0 0 10px",
  },
  small: {
    fontFamily: SANS_STACK,
    color: "#5A5A5A",
    fontSize: "14px",
    lineHeight: "20px",
    margin: "8px 0 0",
  },
  link: {
    color: "#000001",
    fontWeight: 700 as const,
    textDecoration: "underline",
  },
  // The recipient's own block: a hard-edged card, ink border, no fill.
  yours: {
    border: "2px solid #000001",
    padding: "16px 18px 18px",
    margin: "0 0 24px",
  },
  caseNumber: {
    fontFamily: MONO_STACK,
    color: "#000001",
    fontSize: "22px",
    fontWeight: 700 as const,
    lineHeight: "28px",
    margin: "0 0 6px",
  },
  figures: {
    borderCollapse: "collapse" as const,
    margin: "0 0 10px",
  },
  figureCell: {
    border: "2px solid #000001",
    borderRight: "none",
    padding: "14px 10px 12px",
    textAlign: "center" as const,
    verticalAlign: "top" as const,
    width: "33%",
  },
  figureCellLast: {
    border: "2px solid #000001",
    padding: "14px 10px 12px",
    textAlign: "center" as const,
    verticalAlign: "top" as const,
    width: "34%",
  },
  figureValue: {
    fontFamily: MONO_STACK,
    color: "#000001",
    fontSize: "30px",
    fontWeight: 800 as const,
    lineHeight: "34px",
    margin: "0 0 4px",
  },
  figureLabel: {
    fontFamily: SANS_STACK,
    color: "#2A2A2A",
    fontSize: "14px",
    fontWeight: 600 as const,
    lineHeight: "18px",
    margin: 0,
  },
} as const;
