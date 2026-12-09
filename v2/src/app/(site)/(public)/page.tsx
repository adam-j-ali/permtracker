/**
 * Home Page
 *
 * Public landing page for PERM Tracker.
 * Complete landing page matching mockup-home-v2.html design.
 *
 * Sections, in order:
 * 1. HeroSection - the measured wait, the case lookup, the doors, and the
 *    departures board (now deciding, decided, waiting, wage requests)
 * 2. LiveDataBand - the queue tape and the day-by-day charts (PermPulse)
 * 3. RoadSection - six stops to a green card, each with its real paperwork
 *    and its calculator
 * 4. DataShelf - an employer search and the five dataset doors
 * 5. AudienceBlocks - both audiences, equal headings, each with its film
 * 6. AboutSection - the portrait, the record ledger, the reviews
 * 7. FAQSection - Common questions (#faq)
 * 8. CTASection - two doors: check a case, start tracking cases
 * (Footer is rendered by PublicLayout)
 *
 * The practitioner sections (the product tour, Stakes, Security) live
 * WHOLE on /for-attorneys: on the homepage, H2s addressed to a caseload are
 * exactly what answer engines aggregate into "what this product is".
 */

import type { Metadata } from "next";
import { getPwdSummary, permPending } from "@/lib/db/pwdCases";
import { SectionDivider } from "@/components/home/SectionDivider";
import { withSocialCard } from "@/lib/socialCard";
import {
  HeroSection,
  AudienceBlocks,
  AboutSection,
  FAQSection,
  CTASection,
} from "@/components/home";
import { RoadSection } from "@/components/home/RoadSection";
import { EverythingBand } from "@/components/home/EverythingBand";
import { YourRoadBand } from "@/components/home/YourRoadBand";
import { ShareYoursBand, StepsBand, UscisBand } from "@/components/home/AfterPermBands";
import type { FormStrip } from "@/components/home/UscisMonthsPicture";
import { getSampleMonths } from "@/lib/db/uscisSample";
import { BOARD_FORMS, NOW_FORMS } from "@/lib/uscisBoard";
import { formReached, monthProgress, type SampleMonthsDoc } from "@/lib/uscisSample";
import {
  getFAQPageSchema,
  getSoftwareApplicationSchema,
  shouldAdvertiseRating,
} from "@/lib/structuredData";
import { openGraphBase } from "@/lib/openGraphBase";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { HOME_FAQS } from "@/components/home/faqData";
import { analystReviewQueue } from "@convex/lib/dolProcessingTimes";
import { DataShelf, LiveDataBand } from "@/components/home/LiveDataBand";
import { pulseHeadline } from "@/lib/pulseStats";
import { deriveFigures } from "@/components/home/dataPageFigures";
import { getCasesMeta, getDisclosureStats } from "@/lib/db/publicData";
import { approvalRate, type CasesMeta } from "@/lib/approvalRate";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { getRecordLedger } from "@/lib/db/recordCounts";
import { getSiteReviews } from "@/lib/reviews/read";
import { getObservedDays } from "@/lib/db/pulse";
import { getCheckTimes } from "@/lib/db/sweepCoverage";
import { getBacklogMatrix } from "@/lib/db/backlog";
import { getNewestBulletin } from "@/lib/db/bulletin";
import { getPermBoard } from "@/lib/db/board";
import { getTodaySoFar } from "@/lib/db/todaySoFar";
import { getPermLine } from "@/lib/db/permLine";
import { getUscisFormMedian } from "@/lib/db/uscisQuarterly";
import { rulerOf } from "@/lib/board";
import type { HeroTrends, HeroWait } from "@/components/home/HeroSection";
import { backlogTrend, dayTrend, waitTrend } from "@/lib/homeTrends";
import { homeMonths } from "@/lib/homeMonths";
import { easternDay } from "@convex/lib/time";
import { PermPulse } from "@/components/pulse/PermPulse";
import { getActivitySeries } from "@/lib/db/activity";
import { decisionViews } from "@/lib/decisionPeriods";
import { DolDaysBoard } from "@/components/pulse/DolDaysBoard";
import { dolDays } from "@/lib/dolDays";
import { getPwdNowDocs } from "@/lib/db/pwdDayQueue";
import { SITE_URL } from "@/lib/constants/site";
import { softFail } from "@/lib/softRead";

// One live DOL figure on the page: a day's window, expired on demand.
// The disclosure files are quarterly, so an hourly window bought
// nothing and cost a regeneration per page per hour across 21,178
// entity pages. A day bounds staleness far below the data's own
// cadence, and the ingests expire it on demand when its data moves
// (the /api/revalidate-* routes).
export const revalidate = 86400;

export const metadata: Metadata = withSocialCard({
  // `absolute` bypasses the root layout's `title.template: "%s | PERM Tracker"`
  // (Next.js docs § Template). Without this, Next.js appends " | PERM Tracker"
  // to a literal that already starts with the brand → "...| PERM Tracker | PERM
  // Tracker" doubled. Using `absolute` is the documented escape hatch.
  // LEADS WITH THE NAME, THEN THE PHRASES PEOPLE SEARCH: "perm tracker" is
  // the largest query in Search Console (the 3 months to Oct 5 2026), and "case status" and "processing times" are the two largest
  // non-brand clusters. "Track" since Oct 28 2026: searches containing it were common,
  // the homepage ranked low on the first page for most and few clicked. "Free" moved to the description. 57 characters.
  // The Nov 7 2026 freeze on this title was lifted by the owner on Oct 6 2026.
  title: { absolute: "PERM Tracker: Track PERM Case Status and Processing Times" },
  // LEADS WITH THE PHRASE THIS PAGE ACTUALLY RANKS FOR: "perm tracker" brings
  // close to half the site's clicks in Search Console. A description that
  // never contains the query is one Google ignores, assembling a snippet
  // from the page instead (trust-badge labels welded together with full
  // stops read like ad copy).
  //
  // Google rewrites descriptions when it judges page text a better answer, and
  // the text it chose opened with the query, bolded. This cannot be forced -
  // no description is guaranteed to be used - but one that answers the query
  // it is competing for has a far better chance than one that never says it.
  //
  // Says what each side does here, with the name as its subject (the gate in
  // brand-signals.test.ts: without the name, Google printed scraped page text).
  // Both halves, like the definition under the H1 (owner, Oct 16 2026: the
  // snippet named only the case lookup). No figure, so it can't go stale. Since Oct 28 2026 tracking
  // and the email alert lead, the two things "track" searches want. 155 characters.
  description:
    "PERM Tracker tracks any PERM case for free: its status, when DOL will likely decide it, and an email the moment it changes. Attorneys track every deadline.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    // Spread openGraphBase to preserve siteName / locale / type / images that
    // Next.js's shallow merge would otherwise drop from the parent layout.
    ...openGraphBase,
    title: "PERM Tracker: Track PERM Case Status and Processing Times",
    // THE SOCIAL DESCRIPTION DRIFTED FROM THE META ONE. The `description` above
    // was rewritten to lead with the free case lookup; this one still opened
    // with "Every PERM filing window, PWD expiration and audit deadline,
    // computed from your case dates" - the software pitch. So the SERP said one
    // thing and every shared link said another, and the shared link is the one
    // a person waiting on a case actually receives.
    description:
      "PERM Tracker tracks any PERM case for free: its status, when DOL will likely decide it, and an email the moment it changes. Attorneys track every deadline.",
    url: "/",
  },
}, "home");

/** The hero's wait: /today's PERM reading, the middle filing day of what DOL decided on its last working day. */
function liveWait(board: Awaited<ReturnType<typeof getPermBoard>>): HeroWait | null {
  const ruler = board?.span ? rulerOf(board.span, board.day) : null;
  return ruler && board ? { days: ruler.waitedDays, on: board.day } : null;
}

/** Each hero figure's direction: the wait against a month before, the line's 30-day flow, the day against its weekday. */
function heroTrends(
  board: Awaited<ReturnType<typeof getPermBoard>>,
  day: ReturnType<typeof pulseHeadline>,
): HeroTrends {
  const now = liveWait(board);
  const before = board?.monthBefore?.span ? rulerOf(board.monthBefore.span, board.monthBefore.day) : null;
  return {
    wait: now ? waitTrend(now.days, before?.waitedDays) : undefined,
    pending: backlogTrend(board?.flow),
    decided: day ? dayTrend(day.day.date, day.changePct) : undefined,
  };
}

export default async function HomePage() {
  // Two independent federal sources with two different as-of stamps, and they
  // must not be conflated: the processing-times snapshot is DOL's weekly queue
  // page, the disclosure stats are its quarterly determination files. Fetched
  // in parallel, server-side, once per revalidate window.
  // The pulse reads our own sweep's record, a third clock: it moves when the
  // sweep finishes, and /api/revalidate-sweep expires this page then. Either
  // read failing drops the band, never the page.
  const [snapshot, disclosure, record, observed, checks, siteReviews, backlog, permBoard, line, pwdSummary, casesMeta, i140Median, wageDocs, series, todaySoFar] = await Promise.all([
    getProcessingTimes(),
    getDisclosureStats(),
    getRecordLedger(),
    getObservedDays().catch(softFail("home/page.getObservedDays", [])),
    getCheckTimes().catch(softFail("home/page.getCheckTimes", null)),
    // The site's approved reviews; never throws (falls back to the last recorded rating).
    getSiteReviews(),
    // The census doc the queue pages read: every filing month, decided and
    // waiting. A failed read draws the hero without its chart.
    getBacklogMatrix().catch(softFail("home/page.getBacklogMatrix", [])),
    // /today's board, saved by each sweep: the wait of the cases DOL decided on its last working day.
    getPermBoard().catch(softFail("home/page.getPermBoard", null)),
    // Where DOL is by our own daily check, ahead of DOL's own table, which can sit unchanged for weeks.
    getPermLine().catch(softFail("home/page.getPermLine", null)),
    // The wage requests still waiting, by our own check (DOL's table is a month or more older).
    getPwdSummary().catch(softFail("home/page.getPwdSummary", null)),
    // DOL's files' outcome totals, for the approval-rate sentence; a failed read drops only the sentence.
    getCasesMeta<CasesMeta>().catch(softFail("home/page.getCasesMeta", null)),
    // USCIS's newest quarterly median for the I-140, for the road's third stop; a failed read leaves its plain line.
    getUscisFormMedian("I-140").catch(softFail("home/page.getUscisFormMedian", null)),
    // The wage check's day document, for the week's determinations beside the week's PERM decisions. It soft-fails
    // to null inside, and the figure then says it isn't counted yet.
    getPwdNowDocs(),
    // Both whole records of decisions (DOL's file and our check), for the chart's weeks, months and years. A failed
    // read leaves the chart with the days above and nothing it can't count.
    getActivitySeries().catch(softFail("home/page.getActivitySeries", [])),
    // Today's decisions so far and the last whole day: the one reading the PERM board and the month pages print too.
    // A failed read leaves the last day's figure from the series above.
    getTodaySoFar().catch(softFail("home/page.getTodaySoFar", null)),
  ]);
  // Past PERM (Dec 2 2026): where USCIS is with each common form, from the sample's months record, by the USCIS board's
  // own rule (formReached), so the homepage, the board and each form's month pages name the same month.
  const monthsDoc = await getSampleMonths().catch(softFail<SampleMonthsDoc | null>("home/page.getSampleMonths", null));
  // The road's bulletin stop names the month its drawn chart shows; unreadable, it names "the newest" instead.
  const newestBulletin = await getNewestBulletin().catch(softFail("home/page.getNewestBulletin", null));
  // Each form's newest receipt months as the board counts them, at least eight and always back to one month before the
  // month USCIS has reached (the board's rule), at most a year, so the lime month is always drawn.
  const uscisStrips: FormStrip[] = monthsDoc
    ? NOW_FORMS.flatMap((form) => {
        const all = monthProgress(monthsDoc, form, 12);
        const reached = formReached(monthsDoc, form)?.reached.month ?? null;
        const at = reached ? all.findIndex((m) => m.month === reached) : -1;
        const months = all
          .slice(0, Math.min(all.length, Math.max(8, at + 2)))
          .map((m) => ({ month: m.month, approved: m.approved, closed: m.closed, withdrawn: m.withdrawn, open: m.open, counted: m.counted }))
          .reverse();
        if (months.length === 0) return [];
        const name = BOARD_FORMS.find((f) => f.form === form)?.name ?? form;
        return [{ form, name, reached, months, href: `/uscis-processing-times/${form.toLowerCase()}` }];
      })
    : [];
  const analyst = snapshot
    ? analystReviewQueue(snapshot.permQueues)
    : undefined;
  const lastDay = pulseHeadline(observed);
  const fileDays = series.find((s) => s.source === "dol-disclosure")?.days ?? [];
  const checkDays = series.find((s) => s.source === "sweep-observed")?.days ?? [];
  // Without the whole record, the chart draws the days the board already read and claims no start date for our check.
  const views = checkDays.length
    ? decisionViews(fileDays, checkDays, easternDay())
    : { ...decisionViews(fileDays, observed, easternDay()), checksFrom: null };
  // The month DOL is deciding: our check first, DOL's own table when the check can't say (lib/permLine.ts).
  const workingMonth = line?.month ?? analyst?.priorityDate ?? null;
  const months = homeMonths(backlog, workingMonth, easternDay().slice(0, 7));
  const pwdPending =
    permPending(pwdSummary) ??
    (snapshot?.pwdPermBacklog?.length ? snapshot.pwdPermBacklog.reduce((sum, r) => sum + r.remainingRequests, 0) : null);

  const baseUrl = SITE_URL;
  const faqSchema = getFAQPageSchema(
    HOME_FAQS.map(({ question, answer }) => ({ question, answer })),
  );
  // The app's one SoftwareApplication node ships ONLY here, whole, with the
  // rating ReviewsLine shows inside it: Google's Software App feature requires a
  // rating or review, and the rating is visible on this page alone. Gated on the
  // review count: below the advertising floor no page emits the node, since one
  // without a rating fails Google's check. One constant (MIN_REVIEWS_TO_ADVERTISE)
  // brings the line and the node back together.
  const appSchema = shouldAdvertiseRating(siteReviews.rating.count)
    ? getSoftwareApplicationSchema(baseUrl, siteReviews.rating)
    : null;

  return (
    <>
      {/* The curtain panel is rendered by the root layout as the first
          child of <body>, so it paints before this page's header. */}
      {/* FAQPage + the app with its rating. Server-built schemas only. */}
      <JsonLdScript schema={faqSchema} />
      {appSchema ? <JsonLdScript schema={appSchema} /> : null}
      {/* In reading order: the board (where DOL is, what it decided, what
          is still waiting), the line and its pace, the road with each
          stage's real paperwork, the search shelf, then the two halves with
          their films. */}
      <HeroSection
        wait={liveWait(permBoard)}
        trends={heroTrends(permBoard, lastDay)}
        approval={approvalRate(casesMeta, observed)}
        months={months}
        board={{
          frontierMonth: workingMonth,
          lastDay: lastDay ? { date: lastDay.day.date, total: lastDay.day.total } : null,
          today: todaySoFar ? { reading: todaySoFar, now: todaySoFar.now } : null,
          pending: record.find((f) => f.href === "/perm-case-status")?.value ?? null,
          checks,
          pwdPending,
        }}
      />
      {/* Every program at a glance, right after the first screen: each one's newest figure, dated and linked. */}
      <EverythingBand />
      <YourRoadBand />
      <LiveDataBand>
        <PermPulse variant="charts" days={observed} checkedAt={checks?.newest ?? null} views={views} />
        {/* Both ends of the step in one row: the week's PERM decisions beside the week's wage determinations. */}
        <DolDaysBoard
          days={dolDays(observed, wageDocs.queue?.days ?? [], easternDay(), 14)}
          rows={false}
          level={3}
          headingId="home-dol-days"
          more={{ href: "/perm-queue#dol-days", label: "Day by day, and each month against a year earlier" }}
          className="mt-10"
        />
      </LiveDataBand>
      {/* Past PERM, in the order people come for it (Dec 2 2026): a USCIS receipt and where USCIS is, how long each step
          after PERM is taking with the field offices and consulates, then their own dates to compare and share. */}
      <UscisBand strips={uscisStrips} />
      <StepsBand />
      <ShareYoursBand />
      <RoadSection
        pwdPending={pwdPending}
        frontierMonth={workingMonth}
        i140MedianMonths={i140Median?.medianMonths ?? null}
        bulletinMonth={newestBulletin?.month ?? null}
      />
      <DataShelf figures={deriveFigures(disclosure)} />
      <AudienceBlocks />
      <AboutSection record={record} rating={siteReviews.rating} reviews={siteReviews.reviews} />
      <FAQSection />
      {/* A stepped seam into the lime close, as the original had. */}
      <SectionDivider kind="step" above="var(--tint)" fill="var(--primary)" />
      <CTASection />
    </>
  );
}
