/**
 * The weekly digest, HTML part, as a subscriber without an account gets it on Tuesday.
 *
 * Rendered from the same DigestData the plain-text part is composed from (convex/lib/newsletterCompose.ts), section for
 * section, so the two never disagree. Facts with their dates; a section with nothing to say is left out. The footer
 * link is the preference center, purpose-scoped per recipient, which is OFF-only by design. The sections are shared
 * parts (./components/WeekSections.tsx): an account holder's Monday summary folds the same issue in after their cases.
 *
 * It opens on the month DOL is deciding, the figure most readers came for. The recipient's own case comes next when
 * they watch one: the stored issue never carries it, `sendBatch` adds it per recipient. It closes on checking a case
 * and one way to keep track of it.
 */
import type { DigestData } from "../../convex/lib/newsletterCompose";
import { CHECK_CASE_URL, dateLabel, SIGNUP_URL } from "../../convex/lib/newsletterCompose";
import { EmailLayout, MainButton, NextStep, Small } from "./components";
import {
  ANALYSTS_AT,
  BulletinSection,
  EmployerMovesSection,
  NoticesSection,
  QueueSection,
  RuleMovesSection,
  UscisMonthSection,
  UscisSection,
  WatchedCaseSection,
} from "./components/WeekSections";
import { SITE_URL } from "../../convex/lib/links";
import { monthLabel } from "@convex/lib/months";

export function BulletinWeekly(d: DigestData) {
  return (
    <EmailLayout
      previewText={`The week of ${dateLabel(d.weekOf)} in PERM and the visa bulletin.`}
      settingsUrl={d.prefsUrl ?? `${SITE_URL}/email-preferences`}
      settingsLabel="Email preferences"
      footerText="You asked for this digest on an alert form and confirmed it. Every figure is DOL's, USCIS's, the State Department's or the Federal Register's, dated as they published it."
      hero={{
        title: d.frontierMonth ? `${ANALYSTS_AT} ${monthLabel(d.frontierMonth)}` : "The week in PERM and the visa bulletin",
        line: `The week of ${dateLabel(d.weekOf)}, from the record.`,
        tint: "blue",
      }}
    >
      {d.watchedCase ? <WatchedCaseSection watchedCase={d.watchedCase} /> : null}

      <QueueSection d={d} monthSaid />
      <BulletinSection d={d} />
      <UscisMonthSection d={d} />
      <UscisSection d={d} />
      <EmployerMovesSection d={d} />
      <RuleMovesSection d={d} />
      <NoticesSection d={d} />

      <MainButton href={CHECK_CASE_URL}>Check a case</MainButton>
      <Small>Any PERM, wage-request, LCA (the wage filing an H-1B needs), H-2A or H-2B number, live from DOL.</Small>
      <NextStep
        title="Track your case"
        body="Free: follow your own green card step by step, or keep your clients’ cases and deadlines."
        href={SIGNUP_URL}
        button="Create an account"
      />
    </EmailLayout>
  );
}

export default BulletinWeekly;
