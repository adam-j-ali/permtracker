/**
 * The follow alert: something happened to an employer's PERM cases, as a group or case by case.
 *
 * What moved comes first, one row per move, each sentence naming who acted
 * (DOL holds, releases, certifies and denies; the employer withdraws). An
 * "every case" follow's row lists the cases under it, each a link to its own
 * page, with the job title and filing month DOL holds so the reader can tell
 * whose case it is. Then
 * a bar for each group: where the employer's pending cases sit today, each
 * bar named with its count.
 *
 * No reason for any move appears here, and none may: DOL publishes none, and
 * an explanation from another employer's story printed beside this one's
 * count is a true fact making a false implication.
 *
 * @module
 */
import { Link, Section, Text } from "react-email";
import * as React from "react";
import { EmailLayout } from "./components";
import { SANS_STACK } from "./components/QueueStamp";
import { formatInt } from "../../convex/lib/format";
import { COUNT_CLOSING, footerOf, stopWords, type FollowKind } from "../../convex/lib/followKinds";
import { closingLine } from "../lib/employerCaseMoves";

export interface EmployerMovedCase {
  number: string;
  url: string;
  /** "Software Engineer, filed Mar 2025", or "" when DOL's record has neither. */
  note: string;
}

export interface EmployerMovedProps {
  employerName: string;
  employerUrl: string;
  moves: {
    dateLabel: string;
    sentence: string;
    tone: "good" | "bad" | "neutral";
    /** An "every case" follow: the cases this row counts, oldest filing first. */
    cases?: EmployerMovedCase[];
    /** Cases the row counts and doesn't list. */
    more?: number;
  }[];
  /** Today's pending mix, or null when the employer isn't in the census (under five pending cases). */
  mix: { pending: number; queue: number; review: number; appeal: number; held: number } | null;
  /** "September 25, 2026": the day the census was taken. */
  asOf: string;
  /** Which size of follow sent this: it decides the footer's "why you got this". */
  scope?: "group" | "each";
  /** A law firm's follow, an employer's H-1B filings or a court (convex/lib/followKinds.ts): its own words, and no pending mix. */
  kind?: FollowKind;
  unsubscribeUrl: string;
  prefsUrl?: string;
}

/** The bars' fills: the site's review amber and appeal red, and waiting yellow for the queue. */
const FILL = { review: "#B45309", appeal: "#B3271A", queue: "#E8A33D" } as const;

/**
 * One row for each group with a case in it, each its own bar against all the pending cases, so a group is named on its
 * bar and no colour has to be matched. In the site's ribbon order: what DOL did, what the employer did, then the queue.
 * A group with any case gets at least 2% so it is visible.
 */
export function mixRows(mix: { pending: number; queue: number; review: number; appeal: number; held: number }) {
  if (mix.pending <= 0) return [];
  return (
    [
      { name: "on hold", n: mix.held, fill: FILL.review },
      { name: "at RFI or other review", n: mix.review - mix.held, fill: FILL.review },
      { name: "under appeal", n: mix.appeal, fill: FILL.appeal },
      { name: "waiting for an analyst", n: mix.queue, fill: FILL.queue },
    ]
      .filter((r) => r.n > 0)
      .map((r) => ({ ...r, w: Math.min(100, Math.max(2, Math.round((100 * r.n) / mix.pending))) }))
  );
}

/** What the date beside each line is. */
const LEAD: Record<FollowKind, string> = { employer: "Recorded", firm: "DOL's file", h1b: "Filed", court: "EOIR's file dated" };

export function EmployerMoved({
  employerName,
  employerUrl,
  moves,
  mix,
  asOf,
  scope = "group",
  kind = "employer",
  unsubscribeUrl,
  prefsUrl,
}: EmployerMovedProps) {
  const rows = mix ? mixRows(mix) : [];
  return (
    <EmailLayout
      previewText={`${employerName}: ${moves[0]?.sentence ?? "its PERM cases moved"}.`}
      hideSettingsLink={!prefsUrl}
      settingsUrl={prefsUrl}
      settingsLabel="Email preferences"
      footerText={footerOf(kind, employerName, scope)}
      footerExtra={
        <Text className="em-text-secondary" style={styles.footerExtra}>
          <Link href={unsubscribeUrl} className="em-link" style={styles.footerLink}>
            {`Stop ${stopWords("and")} alerts`}
          </Link>
        </Text>
      }
    >
      <Section style={styles.stamp}>
        <Text className="em-text-secondary" style={styles.eyebrow}>{kind === "firm" ? "Law firm you follow" : kind === "court" ? "Court you follow" : "Employer you follow"}</Text>
        <Text className="em-text" style={styles.name}>{employerName}</Text>
      </Section>

      {moves.map((m, i) => (
        <Section key={`${m.dateLabel}-${i}`} style={styles.item}>
          <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0}>
            <tbody>
              <tr>
                <td style={m.tone === "good" ? styles.markGood : m.tone === "bad" ? styles.markBad : styles.markNeutral}>
                  &nbsp;
                </td>
                <td style={styles.body}>
                  <Text className="em-text-secondary" style={styles.date}>
                    {`${LEAD[kind]} ${m.dateLabel} `}
                  </Text>
                  <Text className="em-text" style={styles.sentence}>{`${m.sentence}.`}</Text>
                  {(m.cases ?? []).map((c) => (
                    <Text key={c.number} className="em-text-body" style={styles.caseRow}>
                      <Link href={c.url} className="em-link" style={styles.caseLink}>
                        {c.number}
                      </Link>
                      {c.note ? ` ${c.note}` : ""}
                    </Text>
                  ))}
                  {m.more && m.more > 0 ? (
                    <Text className="em-text-secondary" style={styles.caseMore}>
                      {`and ${formatInt(m.more)} more, listed on its page`}
                    </Text>
                  ) : null}
                </td>
              </tr>
            </tbody>
          </table>
        </Section>
      ))}

      {mix && rows.length > 0 ? (
        <Section style={styles.mixWrap}>
          <Text className="em-text-secondary" style={styles.eyebrow}>
            {`Its ${formatInt(mix.pending)} pending cases today`}
          </Text>
          {rows.map((r) => (
            <React.Fragment key={r.name}>
              <Text className="em-text-body" style={styles.legend}>{`${formatInt(r.n)} ${r.name}`}</Text>
              <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} style={styles.bar}>
                <tbody>
                  <tr>
                    <td width={`${r.w}%`} style={{ ...styles.segment, backgroundColor: r.fill }}>
                      &nbsp;
                    </td>
                    {r.w < 100 ? (
                      <td width={`${100 - r.w}%`} style={styles.segment}>
                        &nbsp;
                      </td>
                    ) : null}
                  </tr>
                </tbody>
              </table>
            </React.Fragment>
          ))}
        </Section>
      ) : null}

      <Text className="em-text-body" style={styles.bodyText}>
        {COUNT_CLOSING[kind] ?? closingLine(scope, asOf, mix !== null)}
      </Text>
      <Link href={employerUrl} className="em-link" style={styles.open}>
        {`See every figure for ${kind === "court" ? "the " : ""}${employerName}`}
      </Link>
    </EmailLayout>
  );
}

const MARK = { width: "8px", padding: 0 } as const;

const styles = {
  stamp: { marginBottom: "20px" },
  eyebrow: {
    fontFamily: SANS_STACK,
    color: "#5A5A5A",
    fontSize: "14px",
    fontWeight: 700 as const,
    margin: "0 0 6px 0",
  },
  name: {
    fontFamily: SANS_STACK,
    color: "#1A1A1A",
    fontSize: "26px",
    fontWeight: 700 as const,
    lineHeight: "32px",
    margin: 0,
  },
  item: { marginBottom: "12px" },
  markGood: { ...MARK, backgroundColor: "#2ECC40", border: "2px solid #000001" },
  markBad: { ...MARK, backgroundColor: "#FFFFFE", border: "2px solid #000001" },
  markNeutral: { ...MARK, backgroundColor: "#D4D4D8", border: "2px solid #D4D4D8" },
  body: { paddingLeft: "14px", verticalAlign: "top" as const },
  date: {
    fontFamily: SANS_STACK,
    color: "#5A5A5A",
    fontSize: "14px",
    margin: "0 0 2px 0",
  },
  sentence: {
    fontFamily: SANS_STACK,
    color: "#1A1A1A",
    fontSize: "17px",
    fontWeight: 700 as const,
    lineHeight: "24px",
    margin: 0,
  },
  caseRow: {
    fontFamily: SANS_STACK,
    color: "#2A2A2A",
    fontSize: "15px",
    lineHeight: "22px",
    margin: "6px 0 0 0",
  },
  caseLink: {
    color: "#1A1A1A",
    fontWeight: 600 as const,
    textDecorationLine: "underline" as const,
  },
  caseMore: {
    fontFamily: SANS_STACK,
    color: "#5A5A5A",
    fontSize: "14px",
    lineHeight: "20px",
    margin: "6px 0 0 0",
  },
  mixWrap: { margin: "22px 0 18px 0" },
  bar: { border: "2px solid #000001", borderCollapse: "collapse" as const },
  segment: { height: "18px", padding: 0, fontSize: "1px", lineHeight: "1px" },
  legend: {
    fontFamily: SANS_STACK,
    color: "#2A2A2A",
    fontSize: "14px",
    lineHeight: "21px",
    margin: "10px 0 4px 0",
  },
  bodyText: {
    fontFamily: SANS_STACK,
    color: "#2A2A2A",
    fontSize: "15px",
    lineHeight: "24px",
    margin: "0 0 12px 0",
  },
  open: {
    fontFamily: SANS_STACK,
    color: "#1A1A1A",
    fontSize: "15px",
    fontWeight: 600 as const,
    textDecorationLine: "underline" as const,
  },
  footerExtra: { fontSize: "14px", margin: "8px 0 0 0" },
  footerLink: { color: "#5A5A5A", textDecorationLine: "underline" as const },
} as const;
