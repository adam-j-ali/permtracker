import { PhoneFold } from "@/components/ui/phone-fold";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { PhonePart } from "@/components/ui/phone-part";
import type { Metadata } from "next";

import { BulletinBoard } from "@/components/bulletin/BulletinBoard";
import ShareButtons from "@/components/content/ShareButtons";
import { StepBothSources } from "@/components/community/StepBothSources";
import { ConsularPauseNote } from "@/components/consular/ConsularPauseNote";
import { DataProvenance } from "@/components/data/DataProvenance";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { PlaceInLineAlert } from "@/components/tools/placeInLine/PlaceInLineAlert";
import { FaqList } from "@/components/tools/FaqList";
import { GreenCardLine } from "@/components/tools/GreenCardLine";
import { I485QueuePosition } from "@/components/tools/I485QueuePosition";
import { PackedPlaceInLineAnswer, PackedPriorityDateEstimator } from "@/components/tools/PackedBulletins";
import { packBulletins } from "@/lib/packBulletins";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { PlaceInLineForm, PlaceInLineProvider } from "@/components/tools/placeInLine/PlaceInLineContext";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { boardSummary, categoriesIn, getBulletinBoard } from "@/lib/db/bulletin";
import { getBulletinCheck } from "@/lib/db/bulletinCheck";
import { getLineSnapshot } from "@/lib/db/greenCardLine";
import {
  getFreshness,
  getI485Cells,
  getI485Change,
  getI485Options,
  getI485Releases,
  getI485Trend,
  getVisaBulletinSeries,
  type DatasetFreshness,
} from "@/lib/db/publicData";
import type { I485ChangeTable } from "@/lib/i485/change";
import { pairKey, type I485CellTable } from "@/lib/i485/position";
import { I485CountFollow } from "@/components/policy/I485CountFollow";
import { releaseAnswer, twoCounts, type I485Release, type I485Total } from "@/lib/i485/releases";
import { getUscisMonthly } from "@/lib/db/uscisMonthly";
import { leadLine, type UscisMonthly } from "@/lib/uscisMonthly";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { paceByLine } from "@/lib/perm";
import { PLACE_IN_LINE_PATH, PLACE_SECTION, i485LineOf, placeCategories } from "@/lib/placeInLine";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { getFAQPageSchema } from "@/lib/structuredData";
import { easternDay } from "@/lib/time";
import { getUscisCharts } from "@/lib/uscisChartsFetch";
import { PagePicture } from "@/components/ui/page-picture";
import { GuidesFor } from "@/components/content/GuidesFor";

/**
 * Your place in the green card line: one page for the one question three pages used to answer (Dec 13 2026). It asks
 * a category, a country of birth and a priority date once, and answers on its first screen: both bulletin charts
 * against the date and the chart USCIS takes I-485s by this month, the people ahead in the whole line, the I-485s
 * pending ahead and when the date should come current. Below the answer, each part keeps its own working: the
 * cutoff's history (what was the priority date calculator), who the people ahead are (the green card line), USCIS's
 * inventory release by release (the I-485 queue position), and every line's board. The old addresses answer 308 here,
 * to their own section, and their links' queries still open the page on the same line and date.
 *
 * Each part reads the shared selection (PlaceInLineProvider) and hides its own boxes; the embeds frame a marked part
 * with the boxes above it, so an embedded tool still asks.
 */

const TITLE = "Your Place in the Green Card Line";
const DESCRIPTION =
  "Check an employment-based priority date against both visa bulletin charts, see how many people and I-485s are ahead of it, and when it should come current.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PLACE_IN_LINE_PATH },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: PLACE_IN_LINE_PATH,
  },
}, "green-card-line");

// The bulletin is monthly, USCIS's inventory monthly and the rest quarterly or yearly, so a day bounds staleness far
// below the data's own cadence; the ingests expire the page on demand when their data moves (/api/revalidate-*).
export const revalidate = 86400;

const FAQS = [
  {
    q: "What’s a priority date?",
    a: "For an employment-based case it’s the date DOL received the PERM application, or the date USCIS received the I-140 where no labor certification was required. It’s your place in the queue for a visa number, and it stays with you across most category changes.",
  },
  {
    q: "Which chart should I use, final action or dates for filing?",
    a: "Final action dates govern when a green card can be approved. Dates for filing govern when the adjustment application can be submitted, but only in months when USCIS says it’s honouring that chart, which it announces separately. The answer at the top names the chart USCIS takes this month.",
  },
  {
    q: "Where do these cutoffs come from?",
    a: "From the State Department's own bulletin pages, with most bulletins back to June 2005. A new bulletin usually shows here within a day of State posting it. Every figure is labelled with the bulletin it came from, and each bulletin is one click away on the State Department's own site.",
  },
  {
    q: "What does it mean when a category shows U?",
    a: "Unavailable. No visa numbers are being issued in that category that month, so no priority date is current, however early it is. It usually means the annual limit has been reached and it typically resets at the start of the next fiscal year in October.",
  },
  {
    q: "Can a cutoff move backwards?",
    a: "Yes, and it does. Retrogression happens when demand in a category turns out higher than expected, and a date that was current one month can stop being current the next. That’s the main reason this page shows the whole series.",
  },
  {
    q: "My date went backwards after I filed my I-485. What happens now?",
    a: "Your I-485 stays pending. USCIS can't approve it while your priority date isn't current, so it holds the case until a visa is available again: at the service center where you filed if no interview is needed, or at the National Benefits Center after an interview. You can still renew your work permit and travel document while you wait, and a request for evidence or an interview notice can still come, so keep your address current with USCIS. Dates usually, but not always, come back when the new fiscal year starts on October 1 (USCIS, Visa Retrogression, updated October 11, 2024).",
  },
  {
    q: "Can I use my spouse's country instead of mine?",
    a: "Often, yes. When you and your spouse were born in different countries and you're immigrating together, the law lets you be counted against your spouse's country, so the two of you aren't separated, as long as your spouse qualifies for the green card too (8 U.S.C. 1152(b)(2)). A child can use a parent's country the same way, and someone born where neither parent was born or living can use a parent's country (1152(b)(1) and (4)). Pick that country in the box above. Your attorney confirms it when you file.",
  },
  {
    q: "The cutoff moved forward. Why is the wait no shorter?",
    a: "Because a cutoff has to advance about thirty days a month just for the queue to stay the same length. It moves forward while a calendar month passes, so anyone holding a fixed priority date only gains ground when it advances faster than that. Many employment-based queues moved slower than that, so the date on the page went up while the wait got longer. The pace figures on this page measure it, and the board says how many queues lost ground.",
  },
  {
    q: "How is the count of people ahead different from the I-485s pending?",
    a: "The I-485s pending count only people who have already filed to adjust status in the US, which USCIS publishes by priority date. The people ahead are the whole line: those people, plus everyone with an approved I-140 who can't file yet, plus petitions still waiting for approval. For most priority dates the part that can't file yet is by far the largest.",
  },
  {
    q: "Why is the count of people ahead a range?",
    a: "USCIS counts approved petitions waiting for a visa number but doesn't say which priority dates they hold, so they're spread by when USCIS approved I-140s, moved back by the time the PERM took. That time is measured for petitions filed since October 2023 and assumed for older ones, and a family's size varies by year. The range carries all of it, and it never goes below USCIS's own count.",
  },
  {
    q: "Does it count my spouse and children?",
    a: "Yes. USCIS's count of approved petitions is primary applicants only, so each one is multiplied by the number of people DHS measured getting green cards per principal in this category in fiscal 2023 and 2024: about 2.0 for EB-2 and EB-3, and 2.3 to 2.5 for EB-3 Other Workers. The yearly green card figure beside it counts families too, so the two are in the same units.",
  },
  {
    q: "Where do the years come from?",
    a: "It's the people ahead divided by the green cards the line got in fiscal 2024, from Table V of the State Department's Report of the Visa Office (the newest year published). That's the pace of one past year. It isn't a forecast. Unused family numbers spill into employment categories after the fact. The bulletin doesn't move at a steady rate. The count also runs high where people give up or hold two petitions. So read it as how long the wait would be at last year's pace, and never as a date.",
  },
  {
    q: "Why doesn't it subtract people who give up?",
    a: "Because nobody publishes how many do. Some leave, some switch categories, and some get a green card through marriage or another employer. USCIS also says one person can hold more than one approved petition. All of that makes the count run high. Other calculators assume a rate. This one says the count is high and shows where USCIS's own figures let you check it.",
  },
  {
    q: "Why does my line say the estimate is rough?",
    a: "Where filing is open past the final action date, USCIS has counted everyone who filed, so the estimate can be checked against an actual count. EB-2 mostly adjusts inside the US. For it, a gap of more than double means the spread doesn't fit this line well. The page then shows what the estimate would be if it's off by the same amount everywhere.",
  },
  {
    q: "What’s the pending inventory?",
    a: "A count USCIS publishes each month of every employment-based adjustment of status application it has on hand and hasn’t decided, broken down by country of chargeability, preference category and priority date. It’s a count of the queue, taken from USCIS’s own records.",
  },
  {
    q: "Why are the I-485s pending a range instead of one number?",
    a: "USCIS replaces any cell holding between 1 and 10 applications with the letter D, to avoid identifying the people in it. So the exact total isn’t in the release. The low figure counts every withheld cell as 1 and the high figure counts every one as 10, and the true total is somewhere between them. Other tools resolve each D to 5 and publish a single number, which isn’t a figure USCIS released.",
  },
  {
    q: "Do the I-485s pending count people who haven't filed yet?",
    a: "No, and that's the one gap worth knowing about. An I-485 can only be filed once the Dates for Filing chart reaches your priority date, so this inventory is the filed cohort. Anyone with an earlier priority date than yours is past that same gate by definition, so they're counted. Anyone who's eligible and hasn't filed isn't, and USCIS publishes nothing that would size that group.",
  },
  {
    q: "Why does it say every published application is ahead of me?",
    a: "Usually because filing hasn’t opened for your priority date yet. USCIS publishes each category only as far as the priority dates it holds applications for, and it holds none past the Dates for Filing cutoff, because nobody past that cutoff has been allowed to file. India’s EB-2 chart stands at January 15, 2015 and its published inventory stops at 2015, which is the same boundary seen from two sides.",
  },
  {
    q: "Do the I-485s pending tell me when I’ll get my green card?",
    a: "No. They tell you how many applications sit in front of yours. Turning that into a date needs the rate at which visa numbers are issued in your category and country, which is set annually by statute and rationed month to month through the visa bulletin. The cutoff’s pace on this page covers that half.",
  },
  {
    q: "Does everyone in my family count separately?",
    a: "Yes. A spouse and each child file their own I-485, and each one is a separate pending application in this inventory. That’s why these figures are larger than the number of households waiting.",
  },
];

/** Answered from the releases themselves, so neither is ever a sentence about an old one. */
const releaseFaqs = (releases: readonly I485Release[], totals: readonly I485Total[], monthly: UscisMonthly | null) => {
  const newest = totals.at(-1);
  const counted = leadLine(monthly, "I-485")?.points.findLast((p) => p.pending !== null);
  return [
    { q: "When does USCIS release the I-485 inventory?", a: releaseAnswer(releases, totals) },
    ...(newest && counted
      ? [{ q: "Why does another USCIS report show a different number of pending I-485s?", a: twoCounts(newest, { month: counted.month, pending: counted.pending! }) }]
      : []),
  ];
};

export default async function PlaceInLinePage() {
  const [bulletins, board, uscis, check, snapshot] = await Promise.all([
    getVisaBulletinSeries(),
    getBulletinBoard().catch(softFail("tools/i485-queue-position/page.getBulletinBoard", null)),
    // The newest bulletin month USCIS names and its chart for employment-based filings: the bulletin is
    // forward-dated, so late in a month the next one is already out. Never fatal.
    getUscisCharts(),
    getBulletinCheck().catch(softFail("tools/i485-queue-position/page.getBulletinCheck", null)),
    getLineSnapshot(),
  ]);
  const [cells, options, trend, freshness, change, releases, monthly] = await Promise.all([
    // Every inventory read is defaulted and recorded rather than allowed to throw: a frontend deployed ahead of its
    // data hits exactly this window, and the tool renders its own empty state from an empty table.
    getI485Cells().catch(softFail<I485CellTable>("tools/i485-queue-position/page.getI485Cells", {})),
    getI485Options().catch(softFail<{ country: string; categories: string[] }[]>("tools/i485-queue-position/page.getI485Options", [])),
    getI485Trend().catch(softFail<I485Total[]>("tools/i485-queue-position/page.getI485Trend", [])),
    getFreshness().catch(softFail<Record<string, DatasetFreshness>>("tools/i485-queue-position/page.getFreshness", {})),
    getI485Change().catch(softFail<I485ChangeTable | null>("tools/i485-queue-position/page.getI485Change", null)),
    getI485Releases().catch(softFail<I485Release[]>("tools/i485-queue-position/page.getI485Releases", [])),
    getUscisMonthly().catch(softFail("tools/i485-queue-position/page.getUscisMonthly", null)),
  ]);

  // The selector offers what the archive holds, computed here rather than declared: a hardcoded list offered lines
  // the archive didn't hold, and each rendered an empty answer. USCIS's inventory adds its religious workers line.
  const categoryCodes = categoriesIn(bulletins);
  const categories = placeCategories(categoryCodes, options.flatMap((o) => o.categories));

  // Each chart's pace per line, in the bulletin's keys for the answer and the line count, and in USCIS's for the
  // inventory tool (its own table's keys). Only the four fields a pace needs travel, never a cell's history.
  const pace = paceByLine(board?.finalAction ?? [], (c) => `${c.category}|${c.country}`);
  const filingPace = paceByLine(board?.datesForFiling ?? [], (c) => `${c.category}|${c.country}`);
  const i485Pace = paceByLine(board?.finalAction ?? [], (c) => {
    const pair = i485LineOf(c.category, c.country);
    return pairKey(pair.country, pair.category);
  });

  // A mirror records itself as "<source> (mirror; original: ...)", so the word is the shape to test for. Counted
  // here, so it can't drift when the ingest changes.
  const isMirror = (url: string) => url.toLowerCase().includes("mirror");
  const provenance =
    bulletins.length > 0
      ? {
          newestIsMirror: isMirror(bulletins[bulletins.length - 1]!.sourceUrl),
          mirrored: bulletins.filter((b) => isMirror(b.sourceUrl)).length,
          total: bulletins.length,
        }
      : null;

  // Decided once, on the server, and passed down: a client component reading the clock on an otherwise static page
  // disagrees with the server render across midnight.
  const today = easternDay();
  // One object for both answers, so the page's data carries the archive once.
  const packedBulletins = packBulletins(bulletins);
  // The newest Dates for Filing chart explains the state most I-485 readers land in: past what USCIS publishes
  // because filing hasn't opened for their date.
  const newestBulletin = bulletins[bulletins.length - 1] ?? null;
  const i485AsOf = freshness["i485-inventory"]?.asOf ?? null;
  const faqs = [...FAQS, ...releaseFaqs(releases, trend, monthly)];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={getFAQPageSchema(faqs)} />
      <PlaceInLineProvider categories={categories}>
        <header>
          <PagePicture name="queue" />{" "}
          <h1 className={PAGE_TITLE}>Your place in the green card line</h1>{" "}
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
            See whether your priority date is current, and who&apos;s ahead of you.
          </p>
        </header>{" "}
        {/* The boxes the whole page answers from, and the answer. Each embed shows both above its own part. */}
        <section id={PLACE_SECTION.form} data-embed="priority-date i485-position" className="mt-6 scroll-mt-24 object p-5 sm:p-6">
          <PlaceInLineForm />
        </section>{" "}
        <section data-embed="priority-date i485-position" className="mt-4">
          <PackedPlaceInLineAnswer
            packed={packedBulletins}
            uscis={uscis ? { month: uscis.month, employment: uscis.employment } : null}
            pace={pace}
            filingPace={filingPace}
            paceMonth={board?.lastMonth ?? null}
            check={check}
            snapshot={snapshot}
            cells={cells}
            i485AsOf={i485AsOf}
            today={today}
          />
        </section>{" "}
        {/* A date current abroad isn't an interview yet: the pause qualifies the answer, so it follows it. */}
        <ConsularPauseNote className="mt-6" />{" "}
        <div className="mt-6">
          <ShareButtons title="Your place in the green card line" url={PLACE_IN_LINE_PATH} />
        </div>{" "}
        <section id={PLACE_SECTION.bulletin} data-embed="priority-date" className="mt-12 scroll-mt-24">
          <PhonePart title="When your date could be current">
            <PackedPriorityDateEstimator
              packed={packedBulletins}
              categoryCodes={categoryCodes}
              today={today}
              currentBulletinMonth={uscis?.month ?? null}
              currentEmploymentChart={uscis?.employment ?? null}
              provenance={provenance}
            />
          </PhonePart>
        </section>{" "}
        <section id={PLACE_SECTION.line} className="mt-12 scroll-mt-24">
          <GreenCardLine snapshot={snapshot} pace={pace} filingPace={filingPace} paceMonth={board?.lastMonth ?? null} check={check} today={today} />
        </section>{" "}
        <section id={PLACE_SECTION.i485} data-embed="i485-position" className="mt-12 scroll-mt-24">
          <PhonePart
            shutOn="both"
            title="I-485s waiting ahead of you"
            line={trend.length ? `${formatInt(trend.at(-1)!.total)} employment-based I-485s pending at USCIS in all, as of ${formatAsOf(trend.at(-1)!.asOf) ?? trend.at(-1)!.asOf}.` : "Every published I-485 ahead of your priority date."}
          >
            {/* useSearchParams needs a boundary; its fallback is the tool with no parameters (see SearchParamsBoundary). */}
            <SearchParamsBoundary>
              <I485QueuePosition
                cells={cells}
                options={options}
                asOf={i485AsOf}
                trend={trend}
                change={change}
                filingChart={newestBulletin?.datesForFiling ?? null}
                filingChartMonth={newestBulletin?.bulletinMonth ?? null}
                pace={i485Pace}
                check={check}
              />
            </SearchParamsBoundary>
          </PhonePart>
          <I485CountFollow className="mt-6" />
        </section>{" "}
        {board ? (
          <section id={PLACE_SECTION.board} data-embed="visa-bulletin" className="mt-12 scroll-mt-24">
            <PhonePart shutOn="both" title="The visa bulletin" line={`Which lines moved, from ${formatInt(bulletins.length)} monthly bulletins.`}>
              <BulletinBoard board={boardSummary(board)} />
            </PhonePart>
          </section>
        ) : null}{" "}
        {/* The alert, after the answer: a bulletin watcher's next question is "will you tell me when it moves". */}
        <section className="mt-12">
          <PlaceInLineAlert source="priority-date-calculator" />
        </section>{" "}
        <StepBothSources here={PLACE_IN_LINE_PATH} groups={["i485"]} foldOnPhone foldOnWide />{" "}
        <section className="mt-12">
          <PhoneFold
            anchored
            shutOn="both"
            className="fold-row fold-row-wide [&>summary]:py-2"
            title={
              <hgroup className="min-w-0 flex-1">
                <h2 className={SECTION_TITLE}>FAQs</h2>{" "}
                <p className="mt-1 text-base leading-snug text-soft">{`${formatInt(faqs.length)} questions about your place in line, answered.`}</p>
              </hgroup>
            }
          >
            <FaqList items={faqs} />
          </PhoneFold>
        </section>
        <GuidesFor page="/tools/i485-queue-position" skip={["read-your-priority-date-history"]} />{" "}
        <DataProvenance
          datasets={["visa-bulletin", "uscis-eb-awaiting-visa", "uscis-i140-class-country", "i485-inventory", "visa-annual-limits"]}
        />
        <ToolPageFooter
          currentHref={PLACE_IN_LINE_PATH}
          reading={[
            { href: "/tools/green-card-timeline", label: "The whole timeline", note: "Where the wait for a visa number sits against every stage before it." },
            { href: "/tools/eb2-vs-eb3", label: "EB-2 and EB-3 side by side", note: "The same count for both lines at one priority date." },
            { href: "/i140-awaiting-visa", label: "Approved I-140s waiting for a visa", note: "USCIS's count the people-ahead figure spreads, by category and country." },
            { href: "/guides/read-your-priority-date-history", label: "Read your priority date history", note: "How the cutoff for your line has moved, and what that says." },
            { href: "/guides/ultimate-perm-guide-2026", label: "The PERM guide", note: "How the priority date is set, and what preserves it." },
          ]}
        />
      </PlaceInLineProvider>
    </div>
  );
}
