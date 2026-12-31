/**
 * Home Page
 *
 * Public landing page for PERM Tracker.
 *
 * Six sections, in order:
 * 1. HeroSection - the answer (where DOL is), the case box, the steps after PERM
 * 2. EverythingBand - the road: each step's newest figure, numbered, the stop opening its page; the roads beside it
 * 3. YourRoadBand - what a free account gives someone waiting, with its picture
 * 4. AudienceBlocks - the professionals' side
 * 5. AboutSection - why trust it: the record ledger, the reviews
 * 6. FAQSection - common questions (#faq)
 * Each step's own figures, charts and links live on its page, reached from the road.
 * (Footer is rendered by PublicLayout)
 *
 * The practitioner sections (the product tour, Stakes, Security) live
 * WHOLE on /for-attorneys: on the homepage, H2s addressed to a caseload are
 * exactly what answer engines aggregate into "what this product is".
 */

import type { Metadata } from "next";
import { getPwdSummary, permPending } from "@/lib/db/pwdCases";
import { withSocialCard } from "@/lib/socialCard";
import {
  HeroSection,
  AudienceBlocks,
  AboutSection,
  FAQSection,
} from "@/components/home";
import { EverythingBand } from "@/components/home/EverythingBand";
import { YourRoadBand } from "@/components/home/YourRoadBand";
import {
  getFAQPageSchema,
  getSoftwareApplicationSchema,
  shouldAdvertiseRating,
} from "@/lib/structuredData";
import { openGraphBase } from "@/lib/openGraphBase";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { HOME_FAQS } from "@/components/home/faqData";
import { analystReviewQueue } from "@convex/lib/dolProcessingTimes";
import { pulseHeadline } from "@/lib/pulseStats";
import { getCasesMeta } from "@/lib/db/publicData";
import { approvalRate, type CasesMeta } from "@/lib/approvalRate";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { getRecordLedger } from "@/lib/db/recordCounts";
import { getSiteReviews } from "@/lib/reviews/read";
import { getObservedDays } from "@/lib/db/pulse";
import { getCheckTimes } from "@/lib/db/sweepCoverage";
import { getBacklogMatrix } from "@/lib/db/backlog";
import { getPermBoard } from "@/lib/db/board";
import { getTodaySoFar } from "@/lib/db/todaySoFar";
import { getPermLine } from "@/lib/db/permLine";
import { rulerOf } from "@/lib/board";
import type { HeroTrends, HeroWait } from "@/components/home/HeroSection";
import { backlogTrend, dayTrend, waitTrend } from "@/lib/homeTrends";
import { homeMonths } from "@/lib/homeMonths";
import { homeSample } from "@/lib/homeSample";
import { loadPermEstimateContext } from "@/lib/db/permEstimate";
import { easternDay } from "@convex/lib/time";
import { SITE_URL } from "@/lib/constants/site";
import { softFail } from "@/lib/softRead";
import { FlagNoticeBanner } from "@/components/notices/FlagNoticeBanner";
import { readFlagNotice } from "@/lib/db/flagNotice";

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
  title: { absolute: "PERM Tracker: PERM Status, Processing Times and Green Cards" },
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
  // and the email alert lead, the two things "track" searches want. Since Dec 20 2026 it names USCIS receipts and the
  // green card too (the brand result read PERM-only beside a rival's "USCIS case tracker"), and since Dec 22 2026 the
  // data and the deadlines beside the alert. At most 155 characters.
  description:
    "PERM Tracker follows your PERM case, USCIS receipts and green card for free: live DOL and USCIS data, your deadlines, and an email the moment it moves.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    // Spread openGraphBase to preserve siteName / locale / type / images that
    // Next.js's shallow merge would otherwise drop from the parent layout.
    ...openGraphBase,
    title: "PERM Tracker: PERM Status, Processing Times and Green Cards",
    // THE SOCIAL DESCRIPTION DRIFTED FROM THE META ONE. The `description` above
    // was rewritten to lead with the free case lookup; this one still opened
    // with "Every PERM filing window, PWD expiration and audit deadline,
    // computed from your case dates" - the software pitch. So the SERP said one
    // thing and every shared link said another, and the shared link is the one
    // a person waiting on a case actually receives.
    description:
      "PERM Tracker follows your PERM case, USCIS receipts and green card for free: live DOL and USCIS data, your deadlines, and an email the moment it moves.",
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
  const [snapshot, record, observed, checks, siteReviews, backlog, permBoard, line, pwdSummary, casesMeta, todaySoFar, estimates, flagNotice] = await Promise.all([
    getProcessingTimes(),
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
    // Today's decisions so far and the last whole day: the one reading the PERM board and the month pages print too.
    // A failed read leaves the last day's figure from the series above.
    getTodaySoFar().catch(softFail("home/page.getTodaySoFar", null)),
    // The estimator's inputs, for the case box's own example answer; without them the box says it in words.
    loadPermEstimateContext().catch(softFail("home/page.loadPermEstimateContext", null)),
    // Never throws: a failed read draws no notice, and the browser's own read still asks.
    readFlagNotice(),
  ]);
  const analyst = snapshot
    ? analystReviewQueue(snapshot.permQueues)
    : undefined;
  const lastDay = pulseHeadline(observed);
  // The month DOL is deciding: our check first, DOL's own table when the check can't say (lib/permLine.ts).
  const workingMonth = line?.month ?? analyst?.priorityDate ?? null;
  const months = homeMonths(backlog, workingMonth, easternDay().slice(0, 7));
  const sample = estimates ? homeSample(estimates, workingMonth, easternDay()) : null;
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
      {/* Six parts, in reading order: the answer and the case box, the road (each step's newest figure, opening its
          page), what a free account gives, the professionals' side, why trust it, and the questions. Each step's
          own figures, charts and links live on its page, reached from the road. */}
      {/* In this page's own HTML, so a notice that's up is there from the first paint. */}
      <FlagNoticeBanner initial={flagNotice} atHome />
      <HeroSection
        wait={liveWait(permBoard)}
        trends={heroTrends(permBoard, lastDay)}
        approval={approvalRate(casesMeta, observed)}
        months={months}
        sample={sample}
        board={{
          frontierMonth: workingMonth,
          lastDay: lastDay ? { date: lastDay.day.date, total: lastDay.day.total } : null,
          today: todaySoFar ? { reading: todaySoFar, now: todaySoFar.now } : null,
          pending: record.find((f) => f.href === "/perm-case-status")?.value ?? null,
          checks,
          pwdPending,
        }}
      />
      {/* The road, right after the first screen: each step's newest figure, dated, the stop opening its page. */}
      <EverythingBand />
      <YourRoadBand />
      <AudienceBlocks />
      <AboutSection record={record} rating={siteReviews.rating} reviews={siteReviews.reviews} />
      <FAQSection />
    </>
  );
}
