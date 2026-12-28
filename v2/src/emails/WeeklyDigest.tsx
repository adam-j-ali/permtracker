/**
 * The weekly case summary, sent on Monday mornings.
 *
 * Someone managing cases gets their deadlines, most urgent first, the week's counts and what changed on their cases.
 * Someone waiting on their own green card (a digest with `roads`) gets their journey instead: each road with the step
 * it's on, how far along that is and the week's moves, then their deadlines only when they have some.
 *
 * Someone on either side who also takes the weekly bulletin digest gets that week's issue after their cases (`week`,
 * FoldedWeek below), so they get one email that week instead of a second on Tuesday. On a Monday with deadline
 * reminders due they come first (`reminders`), instead of in an email of their own, and the lists under them hold the
 * rest.
 *
 * A quiet week says nothing about being quiet: no "all clear", no "nothing is due".
 */
import { Hr, Link, Section } from "react-email";

import {
  CloseLines,
  DeadlineList,
  DeadlineRows,
  EmailLayout,
  FigureTiles,
  Greeting,
  ItemList,
  LineLink,
  MainButton,
  Para,
  PartTitle,
  RoadBar,
  Small,
  STATUS_BLOCK,
  URGENCY_TINT,
  type DeadlineListItem,
  type EmailHeroProps,
} from "./components";
import { EmailKeepWhole } from "./components/EmailKeepWhole";
import {
  BulletinSection,
  EmployerMovesSection,
  NoticesSection,
  QueueSection,
  RuleMovesSection,
  UscisMonthSection,
  UscisSection,
  WatchedCaseSection,
} from "./components/WeekSections";
import { caseInSentence } from "../../convex/lib/caseLabel";
import { digestItemWords } from "../../convex/lib/deadlineDigestWords";
import { digestStatusLine, roadMoveCount, type DigestContent, type DigestDeadline, type DigestRoad } from "../../convex/lib/digestHelpers";
import { SITE_URL } from "../../convex/lib/links";
import { longDate } from "../../convex/lib/months";
import { NOTIFICATION_SETTINGS_PATH } from "../../convex/lib/mailKinds";
import { dateLabel, type DigestData } from "../../convex/lib/newsletterCompose";
import type { DeadlineDigestItem } from "../../convex/lib/reminderDigest";
import { easternDay } from "../../convex/lib/time";

export interface WeeklyDigestProps {
  /** Complete digest content built by digestHelpers */
  digestContent: DigestContent;
  /** Base URL for the app */
  baseUrl?: string;
  /** URL to manage notification settings */
  settingsUrl?: string;
  /** One-click unsubscribe URL for the weekly case summary (omit to hide the link). */
  unsubscribeUrl?: string;
  /** This week's bulletin digest, for someone who also takes it (convex/newsletter.ts foldFor): it follows their cases. */
  week?: DigestData;
  /** Today's deadline reminders (convex/deadlineDigest.ts), most urgent first. */
  reminders?: DeadlineDigestItem[];
}

interface PartProps {
  digestContent: DigestContent;
  baseUrl: string;
  reminders: DeadlineDigestItem[];
}

export function WeeklyDigest({
  digestContent,
  baseUrl = SITE_URL,
  settingsUrl = `${SITE_URL}${NOTIFICATION_SETTINGS_PATH}`,
  unsubscribeUrl,
  week,
  reminders = [],
}: WeeklyDigestProps) {
  const { roads } = digestContent;
  const part = { digestContent, baseUrl, reminders };
  const today = reminders[0] ? digestItemWords(reminders) : null;
  const opening = roads ? journeyOpening(roads) : summaryOpening(digestContent);
  return (
    <EmailLayout
      previewText={today?.preview ?? opening.preview}
      hero={
        today
          ? { title: today.headline, line: `Today's reminders, then your ${roads ? "journey" : "weekly case summary"}.`, tint: URGENCY_TINT[reminders[0]!.urgency] }
          : opening.hero
      }
      settingsUrl={settingsUrl}
      {...(unsubscribeUrl
        ? {
            footerText: "You get this weekly case summary because it's on in your settings.",
            stopLink: { href: unsubscribeUrl, label: "Unsubscribe from weekly summaries" },
          }
        : {})}
    >
      <Greeting name={digestContent.userName} />
      <DeadlineRows title="Your reminders today" items={rowsOf(reminders, baseUrl)} />
      <CloseLines items={reminders} />
      <Asked asks={digestContent.asks} baseUrl={baseUrl} />
      {roads ? <Journey {...part} roads={roads} /> : <Summary {...part} />}
      {week ? <FoldedWeek d={week} settingsUrl={settingsUrl} /> : null}
    </EmailLayout>
  );
}

/** What a law firm is asking for, each with its day and a way to the case to tick it. */
function Asked({ asks, baseUrl }: { asks: DigestContent["asks"]; baseUrl: string }) {
  if (!asks?.length) return null;
  return (
    <Section>
      <PartTitle big>Your law firm asked</PartTitle>
      <ItemList items={asks.map((a) => ({ title: a.words, href: `${baseUrl}${a.href}`, body: `By ${longDate(a.day) ?? a.day}, from ${a.from}` }))} />
    </Section>
  );
}

/** What each side's email opens on when no reminder is due today, and its inbox preview. */
interface Opening {
  hero: EmailHeroProps;
  preview: string;
}

function summaryOpening({ stats, weekStartDate, weekEndDate, ...d }: DigestContent): Opening {
  const status = statusOf({ stats, ...d });
  return {
    hero: {
      title: status ? status.replace(/\.$/, "") : "Where your cases stand",
      line: `Week of ${shortDay(weekStartDate)} to ${shortDay(weekEndDate)}`,
      tint: stats.overdueCount > 0 ? "bad" : d.next7DaysDeadlines.length > 0 ? "aside" : "blue",
    },
    preview:
      stats.overdueCount + stats.urgentCount > 0
        ? `Your weekly case summary: ${stats.overdueCount} overdue, ${stats.urgentCount} due this week`
        : (status ?? "Where your cases stand this week."),
  };
}

/** One road opens on its own step. Several open on whether anything moved, and each one's block names its step. */
function journeyOpening(roads: readonly DigestRoad[]): Opening {
  const moved = roads.find((r) => r.moves.length > 0);
  const only = roads.length === 1 ? roads[0]! : null;
  return {
    hero: only?.step
      ? { title: only.step, line: only.title, tint: "blue" }
      : { title: moved ? MOVED : "Where your journey stands", tint: "blue" },
    preview: moved ? `${moved.title}: ${moved.moves[0]}` : "Where your journey stands.",
  };
}

const MOVED = "Here's what moved this week";

const statusOf = (d: Pick<DigestContent, "stats" | "next7DaysDeadlines" | "next14DaysDeadlines">) =>
  digestStatusLine({ overdue: d.stats.overdueCount, thisWeek: d.next7DaysDeadlines.filter((x) => !x.todo).length, nextWeek: d.next14DaysDeadlines.filter((x) => !x.todo).length });

/** The case manager's part: the week's deadlines, the counts, then what DOL, the visa center and their own cases did. */
function Summary({ digestContent, baseUrl, reminders }: PartProps) {
  const { stats, recentCaseUpdates } = digestContent;
  const more = Math.max(digestContent.recentCaseUpdateTotal ?? 0, recentCaseUpdates.length) - UPDATES_SHOWN;
  const status = statusOf(digestContent);
  return (
    <>
      {/* After today's reminders, the week's own line sits over the part it's about. */}
      {reminders.length > 0 && status ? <Para>{status}</Para> : null}
      <Deadlines digestContent={digestContent} baseUrl={baseUrl} reminders={reminders} />
      <FigureTiles
        tiles={[
          { value: String(stats.totalActiveCases), label: "Active cases" },
          { value: String(stats.overdueCount), label: "Overdue", ...(stats.overdueCount > 0 ? { edge: STATUS_BLOCK.bad.fill } : {}) },
          { value: String(stats.urgentCount), label: "This week", ...(stats.urgentCount > 0 ? { edge: STATUS_BLOCK.aside.fill } : {}) },
          { value: String(stats.unreadNotificationCount), label: "Unread alerts" },
        ]}
      />
      <MainButton href={`${baseUrl}/cases`}>View all cases</MainButton>
      {digestContent.shared?.length ? (
        <Section>
          <PartTitle big>Cases shared with you</PartTitle>
          {digestContent.shared.map((road) => (
            <Road key={road.href} road={road} baseUrl={baseUrl} named />
          ))}
        </Section>
      ) : null}
      <EmployersWeek lines={digestContent.employers} />
      {digestContent.nvc ? (
        <Section>
          <PartTitle>At the National Visa Center</PartTitle>
          <Para>{digestContent.nvc}</Para>
          <LineLink href={`${baseUrl}/cases?nvc=true`}>See which cases</LineLink>
        </Section>
      ) : null}
      {recentCaseUpdates.length > 0 ? (
        <Section>
          <PartTitle>Recent activity</PartTitle>
          <ItemList
            items={recentCaseUpdates.slice(0, UPDATES_SHOWN).map((u) => ({
              title: caseInSentence(u, "Your case"),
              href: `${baseUrl}/cases/${u.caseId}`,
              body: `${u.changeDescription}, ${shortDay(easternDay(u.updatedAt))}`,
            }))}
          />
          {more > 0 ? (
            <Small>
              {`${more} more ${more === 1 ? "update" : "updates"} this week, all in `}
              <Link href={`${baseUrl}/cases`} className="em-link" style={styles.inlineLink}>
                your case list
              </Link>
              .
            </Small>
          ) : null}
        </Section>
      ) : null}
    </>
  );
}

const UPDATES_SHOWN = 5;

/** The waiting side's part: each road, then their deadlines only when they have some, then their journey. */
function Journey({ digestContent, baseUrl, reminders, roads }: PartProps & { roads: DigestRoad[] }) {
  const alone = roads.length === 1 && reminders.length === 0;
  return (
    <>
      {reminders.length > 0 && roadMoveCount(roads) > 0 ? <Para>{`${MOVED}.`}</Para> : null}
      {roads.map((road) => (
        // One road's name and step are the email's opening; beside others, or under reminders, each says its own.
        <Road key={road.href} road={road} baseUrl={baseUrl} named={!(alone && road.step)} />
      ))}
      <Deadlines digestContent={digestContent} baseUrl={baseUrl} reminders={reminders} heading="Your deadlines" />
      <MainButton href={`${baseUrl}/dashboard`}>Open your journey</MainButton>
      <EmployersWeek lines={digestContent.employers} />
    </>
  );
}

function Road({ road, baseUrl, named }: { road: DigestRoad; baseUrl: string; named: boolean }) {
  return (
    <Section style={styles.road}>
      {named ? <PartTitle>{road.title}</PartTitle> : null}
      {road.from ? <Small>{road.from}</Small> : null}
      {named && road.step ? <Para>{road.step}</Para> : null}
      {road.track ? <RoadBar {...road.track} /> : null}
      {road.moves.length > 0 ? <ItemList items={road.moves.map((title) => ({ mark: STATUS_BLOCK.good.fill, title }))} /> : null}
      {(road.notes ?? []).map((line, i) => (
        <Note key={`note-${i}`} line={line} />
      ))}
      {(road.employer ?? []).map((line, i) => (
        <Para key={`employer-${i}`}>{line}</Para>
      ))}
      <LineLink href={`${baseUrl}${road.href}`}>See every step</LineLink>
    </Section>
  );
}

/** A road's note. One that ends on an address (a notice's, or the page that says how to ask) links it by name. */
function Note({ line }: { line: string }) {
  const notice = /^(.*\S)\s+(https:\/\/\S+)$/.exec(line);
  if (notice) return <LinkedNote words={notice[1]!} href={notice[2]!} label="Read the notice" />;
  const how = /^(.*\S)\s+How to ask: permtracker\.app(\/\S+)\.$/.exec(line);
  if (how) return <LinkedNote words={how[1]!} href={`${SITE_URL}${how[2]!}`} label="How to ask" />;
  return <Para>{line}</Para>;
}

function LinkedNote({ words, href, label }: { words: string; href: string; label: string }) {
  return (
    <Para>
      <EmailKeepWhole>{words}</EmailKeepWhole>{" "}
      <Link href={href} className="em-link-strong" style={styles.noteLink}>
        {label}
      </Link>
    </Para>
  );
}

/** The week's deadlines that aren't among today's reminders. Under those, each heading says "also". */
function Deadlines({ digestContent, baseUrl, reminders, heading }: PartProps & { heading?: string }) {
  const key = (d: DigestDeadline) => `${d.caseId}|${d.deadlineType}|${d.deadlineDate}`;
  const listed = new Set(reminders.map(key));
  const rest = [...digestContent.overdueDeadlines, ...digestContent.next7DaysDeadlines, ...digestContent.next14DaysDeadlines].filter((d) => !listed.has(key(d)));
  if (rest.length === 0) return null;
  return (
    <>
      {heading ? <PartTitle>{heading}</PartTitle> : null}
      <DeadlineList items={rowsOf(rest, baseUrl)} label={(words) => (reminders.length > 0 ? `Also ${words.toLowerCase()}` : words)} />
    </>
  );
}

const rowsOf = (items: readonly (DigestDeadline & { note?: string })[], baseUrl: string): DeadlineListItem[] =>
  items.map((d) => ({ ...d, what: caseInSentence(d, "Your case"), href: `${baseUrl}/cases/${d.caseId}` }));

/** What DOL did this week with the employers they follow or manage cases for (convex/lib/employerWeek.ts). */
function EmployersWeek({ lines }: { lines?: string[] }) {
  if (!lines?.length) return null;
  return (
    <Section>
      <PartTitle>Your employers this week</PartTitle>
      {lines.map((line) => (
        <Para key={line}>{line}</Para>
      ))}
    </Section>
  );
}

/**
 * The week's bulletin digest after a person's cases, for someone who takes it: the case they watch first when it isn't
 * one of their saved cases, then the news (rules that moved, notices, employer-wide moves), then the week's figures.
 * The same parts the Tuesday digest is drawn from (./components/WeekSections.tsx). Its way out is Settings, where the
 * account lists the digest beside its other subscriptions.
 */
function FoldedWeek({ d, settingsUrl }: { d: DigestData; settingsUrl: string }) {
  return (
    <>
      <Hr className="em-divider" style={styles.divider} />
      <PartTitle big>The week in PERM and the visa bulletin</PartTitle>
      <Small>{`From the record, the week of ${dateLabel(d.weekOf)}.`}</Small>
      {d.watchedCase ? <WatchedCaseSection watchedCase={d.watchedCase} /> : null}
      <RuleMovesSection d={d} />
      <NoticesSection d={d} />
      <EmployerMovesSection d={d} />
      <QueueSection d={d} />
      <BulletinSection d={d} newOnly />
      <UscisMonthSection d={d} />
      <UscisSection d={d} />
      <Small>
        Every figure here comes from DOL, USCIS, the State Department or the Federal Register, dated as they published
        it. We don&apos;t predict any of them.
      </Small>
      <Small>
        It comes with this summary because you asked for the weekly digest. You can stop it in{" "}
        <Link href={settingsUrl} className="em-link" style={styles.inlineLink}>
          your notification settings
        </Link>
        .
      </Small>
    </>
  );
}

/** A day in a short line, "Dec 14": the date's own calendar day. */
function shortDay(dateStr: string): string {
  return new Date(`${dateStr}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

const styles = {
  road: { margin: "0 0 12px 0" },
  divider: { borderTop: "2px solid #000001", margin: "28px 0 24px" },
  noteLink: { color: "#000001", fontWeight: 600 as const, textDecorationLine: "underline" as const },
  inlineLink: { color: "#5A5A5A", textDecorationLine: "underline" as const },
} as const;
