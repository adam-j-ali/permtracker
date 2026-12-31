/**
 * The weekly digest's sections, one part each, shared by the two emails that carry them: the Tuesday digest a
 * subscriber without an account gets (BulletinWeekly.tsx, in its own order) and the account holder's Monday summary,
 * which folds the same issue in after their cases (WeeklyDigest.tsx, `FoldedWeek`). One part per section, so the two
 * can't word a figure two ways. Facts with their dates; a section with nothing to say renders nothing.
 */
import { Section } from "react-email";
import type * as React from "react";

import type { DigestData, WatchedCase } from "../../../convex/lib/newsletterCompose";
import {
  dateLabel,
  monthsLabel,
  USCIS_MONTH_PATH,
  uscisIsNews,
  uscisMonthIsNews,
  uscisMonthSentences,
  watchedCaseNext,
} from "../../../convex/lib/newsletterCompose";
import { formatInt } from "../../../convex/lib/format";
import { SITE_URL } from "../../../convex/lib/links";
import { BAR_FILL, BarList } from "./BarList";
import { Facts, ItemList, LineLink, Para, PartTitle, Small } from "./EmailParts";
import { FigureTiles } from "./FigureTiles";
import { STATUS_BLOCK } from "./StatusRail";
import { monthLabel } from "@convex/lib/months";

const site = SITE_URL;

/** One section of the week: its heading, set off from the one above. */
function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Section style={{ margin: "0 0 20px 0" }}>
      <PartTitle>{title}</PartTitle>
      {children}
    </Section>
  );
}

/** The reader's own watched case: the only part that is theirs, so it goes first. */
export function WatchedCaseSection({ watchedCase }: { watchedCase: WatchedCase }) {
  const next = watchedCaseNext(watchedCase);
  return (
    <Part title="Your case">
      <Facts
        rows={[
          { label: "Case number", value: watchedCase.caseNumber, mono: true },
          ...(watchedCase.status ? [{ label: "Status when we last checked it for you", value: watchedCase.status }] : []),
        ]}
      />
      {watchedCase.status ? null : <Para>We haven&apos;t recorded a status for it yet.</Para>}
      {next ? <Para>{next}</Para> : null}
      <LineLink href={watchedCase.url}>Check it live</LineLink>
    </Part>
  );
}

/**
 * DOL's queue: the month analyst review is deciding, the average and the pending count. `monthSaid` leaves the month
 * out where the email already opened on it.
 */
export function QueueSection({ d, monthSaid = false }: { d: DigestData; monthSaid?: boolean }) {
  const figures = [
    ...(d.averageDays !== null ? [{ value: formatInt(d.averageDays), label: "average days to a determination" }] : []),
    ...(d.pendingCases !== null ? [{ value: formatInt(d.pendingCases), label: "pending PERM cases in the live record" }] : []),
  ];
  if (!d.frontierMonth && figures.length === 0) return null;
  return (
    <Part title="DOL's queue">
      {d.frontierMonth && !monthSaid ? <Facts rows={[{ label: ANALYSTS_AT, value: monthLabel(d.frontierMonth) }]} /> : null}
      {figures.length > 0 ? <FigureTiles tiles={figures} /> : null}
      <Small>
        {d.dolAsOf
          ? `DOL's processing-times page as of ${dateLabel(d.dolAsOf)}. The live record as of the week of ${dateLabel(d.weekOf)}.`
          : `The live record as of the week of ${dateLabel(d.weekOf)}.`}
      </Small>
      <LineLink href={`${site}/perm-queue#wait`}>Processing times</LineLink>
    </Part>
  );
}

/** What the queue's month is, before the month itself. */
export const ANALYSTS_AT = "DOL's analysts are deciding cases filed in";

/**
 * The newest visa bulletin's moves. A bulletin an earlier issue already carried is left out, Monday and Tuesday alike:
 * nothing to say, say nothing. (`newOnly` is kept for callers; both read the same rule now.)
 */
export function BulletinSection({ d }: { d: DigestData; newOnly?: boolean }) {
  if (!d.bulletinMonth || !d.bulletinMoves || d.bulletinRepeat) return null;
  return (
    <Part title={`The ${monthLabel(d.bulletinMonth)} visa bulletin`}>
      <FigureTiles
        tiles={[
          { value: String(d.bulletinMoves.advanced), label: "advanced", edge: STATUS_BLOCK.good.fill },
          { value: String(d.bulletinMoves.held), label: "unchanged", edge: "#B9B9C0" },
          { value: String(d.bulletinMoves.retrogressed), label: "went backwards", edge: STATUS_BLOCK.bad.fill },
        ]}
      />
      <Small>
        {`Final action dates in ${d.bulletinMoves.total} category and country cells, compared with the bulletin before it.`}
      </Small>
      <LineLink href={`${site}/visa-bulletin/${d.bulletinMonth}`}>Every cutoff and what moved</LineLink>
    </Part>
  );
}

/** USCIS's monthly report to Congress, the week a month first lands. */
export function UscisMonthSection({ d }: { d: DigestData }) {
  if (!d.uscisMonth || !uscisMonthIsNews(d)) return null;
  return (
    <Part title={`USCIS's report for ${monthLabel(d.uscisMonth.month)}`}>
      <Para>{uscisMonthSentences(d.uscisMonth).join(" ")}</Para>
      <LineLink href={`${site}${USCIS_MONTH_PATH}`}>Every month since the report began</LineLink>
    </Part>
  );
}

/** USCIS's quarterly medians, the week a quarter first lands. */
export function UscisSection({ d }: { d: DigestData }) {
  if (!uscisIsNews(d)) return null;
  const medians = d.uscisMedians ?? [];
  const longest = Math.max(...medians.map((m) => m.medianMonths));
  return (
    <Part title={`USCIS's quarterly typical times, ${d.uscisQuarter}`}>
      <BarList rows={medians.map((m) => ({ label: `${m.label}: ${monthsLabel(m.medianMonths)} months`, share: (100 * m.medianMonths) / longest, fill: BAR_FILL.count }))} />
      <Small>
        Typical months to a decision in the quarter, from USCIS&apos;s own workbook. The 80% figure on USCIS&apos;s
        processing-times page is a different measure.
      </Small>
      <LineLink href={`${site}/uscis-processing-times`}>Every form</LineLink>
    </Part>
  );
}

/** The week's employer-wide moves: who acted, never why. */
export function EmployerMovesSection({ d }: { d: DigestData }) {
  if ((d.employerMoves?.length ?? 0) === 0) return null;
  return (
    <Part title="Employer-wide moves this week">
      <ItemList
        items={(d.employerMoves ?? []).map((m) => ({
          title: m.name,
          href: m.url ?? undefined,
          body: `${m.sentence} (recorded ${dateLabel(m.date)}).`,
        }))}
      />
      <Small>DOL gives no reason for a hold or a batch, and neither do we.</Small>
      <LineLink href={`${site}/perm-employers/under-review`}>Every employer, and following one</LineLink>
    </Part>
  );
}

/** The steps rules took this week. */
export function RuleMovesSection({ d }: { d: DigestData }) {
  if ((d.ruleMoves?.length ?? 0) === 0) return null;
  return (
    <Part title="Rules that moved this week">
      <ItemList items={(d.ruleMoves ?? []).map((m) => ({ title: m.sentence, href: m.url }))} />
      <LineLink href={`${site}/policy-changes#pipeline`}>Every rule on its way, step by step</LineLink>
    </Part>
  );
}

/** The week's Federal Register documents. */
export function NoticesSection({ d }: { d: DigestData }) {
  if (d.notices.length === 0) return null;
  return (
    <Part title="On the record this week">
      <ItemList items={d.notices.map((n) => ({ over: `${dateLabel(n.publicationDate)}, ${n.type}`, title: n.title, href: n.url }))} />
      <LineLink href={`${site}/policy-changes`}>All notices</LineLink>
    </Part>
  );
}
