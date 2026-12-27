/**
 * The follow alert: something happened to an employer's PERM cases, as a group or case by case.
 *
 * What moved comes first, each sentence naming who acted (DOL holds, releases, certifies and denies; the employer
 * withdraws). An "every case" follow lists the cases under each move, each a link to its own page, with the job title
 * and filing month DOL holds so the reader can tell whose case it is. Then where the employer's pending cases sit
 * today, each group's bar named with its count.
 *
 * No reason for any move appears here, and none may: DOL publishes none, and
 * an explanation from another employer's story printed beside this one's
 * count is a true fact making a false implication.
 *
 * @module
 */
import * as React from "react";
import { BAR_FILL, BarList, EmailLayout, ItemList, MainButton, Para, Small, STATUS_BLOCK } from "./components";
import { formatInt } from "../../convex/lib/format";
import { COUNT_CLOSING, footerOf, stopWords, type FollowKind, type ToldInParts } from "../../convex/lib/followKinds";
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
    /** The sentence in its parts, for a law firm, H-1B filings or a court. */
    told?: ToldInParts;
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

/** The bars' fills, the site's status colours: orange where DOL has stopped to ask or hold, red under appeal, yellow waiting. */
const FILL = { review: BAR_FILL.hold, appeal: BAR_FILL.bad, queue: BAR_FILL.waiting } as const;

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

/** What each kind of follow is called, and its button. */
const KINDS: Record<FollowKind, { what: string; button: string }> = {
  employer: { what: "an employer", button: "See this employer" },
  firm: { what: "a law firm", button: "See this law firm" },
  h1b: { what: "an employer", button: "See this employer" },
  court: { what: "a court", button: "See this court" },
};

const TINT = { good: "good", bad: "bad", neutral: "blue" } as const;
const EDGE = { good: STATUS_BLOCK.good.fill, bad: STATUS_BLOCK.bad.fill, neutral: STATUS_BLOCK.wait.fill } as const;

/** How the heading's count divides, each part a bar against the whole. */
function Split({ parts }: { parts: NonNullable<ToldInParts["split"]> }) {
  const whole = parts.reduce((sum, p) => sum + p.n, 0);
  return <BarList rows={parts.map((p) => ({ label: p.label, share: (100 * p.n) / whole, fill: BAR_FILL[p.fill] }))} />;
}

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
  const only = moves.length === 1 ? moves[0]! : null;
  const when = (m: { dateLabel: string }) => `${LEAD[kind]} ${m.dateLabel}`;
  return (
    <EmailLayout
      previewText={`${employerName}: ${moves[0]?.sentence ?? "its PERM cases moved"}.`}
      hero={{
        title: only ? (only.told?.head ?? only.sentence) : `${moves.length} updates from ${KINDS[kind].what} you follow`,
        line: only ? (
          <>
            <strong>{employerName}</strong>
            <br />
            {when(only)}
          </>
        ) : (
          <strong>{employerName}</strong>
        ),
        tint: only ? TINT[only.tone] : "blue",
      }}
      stopLink={{ href: unsubscribeUrl, label: `Stop ${stopWords("and")} alerts` }}
      hideSettingsLink={!prefsUrl}
      settingsUrl={prefsUrl}
      settingsLabel="Email preferences"
      footerText={footerOf(kind, employerName, scope)}
    >
      {moves.map((m, i) => (
        <React.Fragment key={`${m.sentence}-${i}`}>
          {only ? null : <ItemList items={[{ mark: EDGE[m.tone], over: when(m), title: m.sentence }]} />}
          {only && m.told?.split?.length ? <Split parts={m.told.split} /> : null}
          {only && m.told?.rest ? <Para>{`${m.told.rest}.`}</Para> : null}
          {m.cases?.length ? <ItemList items={m.cases.map((c) => ({ title: c.number, href: c.url, body: c.note || undefined }))} /> : null}
          {m.more && m.more > 0 ? <Small>{`and ${formatInt(m.more)} more, listed on its page`}</Small> : null}
        </React.Fragment>
      ))}

      {mix && rows.length > 0 ? (
        <BarList
          title={`Its ${formatInt(mix.pending)} pending cases today`}
          rows={rows.map((r) => ({ label: `${formatInt(r.n)} ${r.name}`, share: r.w, fill: r.fill }))}
        />
      ) : null}

      <MainButton href={employerUrl}>{KINDS[kind].button}</MainButton>
      <Small>{COUNT_CLOSING[kind] ?? closingLine(scope, asOf, mix !== null)}</Small>
    </EmailLayout>
  );
}

EmployerMoved.PreviewProps = {
  employerName: "Example Systems, Inc.",
  employerUrl: "https://permtracker.app/perm-employers/example-systems-inc",
  moves: [{ dateLabel: "December 23", sentence: "DOL certified 42 of its cases", tone: "good" }],
  mix: { pending: 250, queue: 30, review: 216, appeal: 4, held: 0 },
  asOf: "December 24, 2026",
  unsubscribeUrl: "https://permtracker.app/employer-alert/unsubscribe?token=preview",
  prefsUrl: "https://permtracker.app/prefs?token=preview",
} satisfies EmployerMovedProps;

export default EmployerMoved;
