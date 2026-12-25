import type { Metadata } from "next";

import { RuleCard } from "@/components/policy/RulePipeline";
import { DataProvenance } from "@/components/data/DataProvenance";
import { TrendChip } from "@/components/data/FigureRow";
import { FoldCaret } from "@/components/data/Fold";
import { LinkRows, type LinkRow } from "@/components/data/LinkRows";
import { PageSection } from "@/components/data/PageSection";
import { LineChart } from "@/components/numbers/LineChart";
import { CrumbData } from "@/components/seo/CrumbData";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { UscisReceiptForm } from "@/components/tools/UscisReceiptForm";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { OptWorkPermits } from "@/components/uscis/OptWorkPermits";
import { PostedFollowForm } from "@/components/uscis/PostedFollowForm";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { optPostedTime } from "@/lib/caseStepFigures";
import { readRules } from "@/lib/db/rulePipeline";
import { getSevpLists, type SevpList } from "@/lib/db/sevpEmployers";
import { getPostedReadings, getUscisPosted } from "@/lib/db/uscisPosted";
import { getOptQuarters } from "@/lib/db/uscisQuarterly";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { PROCESSING_TIMES_SOURCE_URL } from "@/lib/processing-times/i140ProcessingTimes";
import { searchOn } from "@/lib/search/switch";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { getFAQPageSchema } from "@/lib/structuredData";
import { OPT_SUBTYPE, optLede, optPostedLine, packOpt, type OptQuarter } from "@/lib/uscisLoads";
import { quarterLabel, monthsPhrase } from "@/lib/uscisQuarterlyShape";
import { countVs, monthsVs } from "@/lib/uscisTrends";
import { monthTick, shortDate } from "@convex/lib/months";
import { standing, type RuleRecord } from "@convex/lib/ruleSteps";
import { easternDay } from "@convex/lib/time";

/**
 * "OPT tracker". The first screen is USCIS's posted time for the OPT and STEM OPT work permit, category (c)(3), in one
 * sentence, and the receipt check; then the posted time over the years, how many are waiting and the quarterly counts,
 * and one list of the pages a student needs next, with DHS's planned rule on practical training folded into it. Every
 * figure and every rule is read from what the site already holds.
 */

const PATH = "/opt-tracker";
const NAME = "OPT tracker";
const TITLE = "OPT Tracker: Status, Processing Time, Counts";
const DESCRIPTION =
  "Check your OPT status by receipt number, see the time USCIS posts for OPT and STEM OPT work permits, and how many are filed, approved and waiting.";
/** DHS's listed rule on practical training, followed by the rule watch. */
const OPT_RULE_RIN = "1653-AA97";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "opt-tracker",
);

// The posted-times, quarterly and policy loaders each expire this page; a day bounds it otherwise.
export const revalidate = 86400;

const day = (iso: string) => formatAsOf(iso) ?? iso;
const tenths = (v: number) => String(Math.round(v * 10) / 10);
const outside = { target: "_blank", rel: "noopener noreferrer" } as const;

/** The two main (c)(3) kinds waiting when the newest quarter ended, each against the one before it. */
function waiting(quarters: OptQuarter[]) {
  const newest = quarters.at(-1);
  if (!newest) return [];
  const before = quarters.at(-2);
  return ([
    ["C03B", "OPT after graduating"],
    ["C03C", "STEM OPT extension"],
  ] as const).flatMap(([code, label]) => {
    const now = newest.kinds[code]?.pending ?? null;
    if (now === null) return [];
    const was = before?.kinds[code]?.pending ?? null;
    return [{ key: code, label, value: formatInt(now), trend: before ? countVs(now, was, "the quarter before", "fewer") : undefined }];
  });
}

/** The busiest employer on ICE's newest OPT list; null with no list. */
function busiest(lists: SevpList[]): string | null {
  const list = lists.find((l) => l.list === "opt" && l.year === lists[0]?.year);
  const top = list?.rows[0];
  return list && top ? `${top.employer} had the most in ICE's ${list.year} list: ${formatInt(top.total)} students.` : null;
}

export default async function OptTrackerPage() {
  const today = easternDay();
  // Throws on a failed read, so the page keeps its last good render rather than showing no posted time.
  const [posted, readings, quarterRows, rules, lists] = await Promise.all([
    getUscisPosted(),
    getPostedReadings("I-765", OPT_SUBTYPE).catch(softFail("opt-tracker/page.readings", null)),
    getOptQuarters().catch(softFail("opt-tracker/page.quarters", [])),
    readRules([OPT_RULE_RIN]).catch(softFail("opt-tracker/page.rule", new Map<string, RuleRecord>())),
    getSevpLists().catch(softFail<SevpList[]>("opt-tracker/page.employers", [])),
  ]);
  const time = optPostedTime(posted, today);
  const line = readings ? optPostedLine(readings.readings) : null;
  const quarters = packOpt(quarterRows);
  const newest = quarters.at(-1);
  const rule = rules.get(OPT_RULE_RIN) ?? null;
  const hires = busiest(lists);

  // The posting before the newest, only when the line ends on the posting the figure is read from.
  const previous = time && line?.points.at(-1)?.[0] === time.postedOn ? line.points.at(-2)?.[1] : undefined;
  const trend = time ? monthsVs(time.min, previous, "the posting before") : undefined;
  const counts = waiting(quarters);
  const more: LinkRow[] = [
    { href: "/tools/cap-gap-calculator", title: "Cap-gap and OPT days", note: "How long cap-gap covers you, and your unemployment days left." },
    { href: "/tools/ead-extension", title: "Was my work permit extended?", note: "If you filed to renew it, whether it still counts and until when." },
    { href: "/h1b-lottery-odds", title: "H-1B lottery odds" },
    { href: "/opt-employers", title: "Who hires on OPT", note: hires ?? "ICE's own lists of the employers with the most students." },
    { href: "/green-card-timelines", title: "Add your OPT dates", note: "They join the timelines other people shared." },
    { href: "/blog/opt-fee-proposal-2026", title: "DHS's proposal on OPT fees" },
  ];

  const faqs = [
    ...(time
      ? [{ q: "How long does OPT take?", a: `In its ${day(time.postedOn)} posting USCIS posts ${monthsPhrase(time.min)} for category (c)(3), which covers OPT and STEM OPT: it decided 8 in 10 of those it finished over the past six months within that.` }]
      : []),
    {
      q: "How do I check my OPT status?",
      a: "Type the receipt number from your I-765 notice into the box on this page. It shows where USCIS has the case and can email you when it moves.",
    },
    ...(newest ? [{ q: "How many people are waiting for OPT?", a: optLede(newest) }] : []),
  ];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <CrumbData path={PATH} name={NAME} />
      <JsonLdScript schema={getFAQPageSchema(faqs)} />

      <header>
        <PagePicture name="cap" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{NAME}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          {keepWhole(
            time
              ? `USCIS posts ${monthsPhrase(time.min)} for OPT and STEM OPT work permits, category (c)(3), as of ${day(time.postedOn)}.`
              : "What USCIS posts for an OPT or STEM OPT work permit, and how many are waiting.",
          )}
        </p>
      </header>

      <section id="track" aria-labelledby="track-title" className="object mt-6 max-w-3xl p-5 sm:p-6">
        <h2 id="track-title" className="font-heading text-2xl font-bold">
          Check your OPT status
        </h2>{" "}
        <UscisReceiptForm compact className="mt-4" />
      </section>{" "}

      <PageSection id="times" title="How long it takes">
        {time ? (
          <>
            <div className="grid grid-cols-1 items-center gap-x-10 gap-y-5 lg:grid-cols-[auto_minmax(0,1fr)] [&>*]:min-w-0">
              <div>
                <p className="font-heading text-5xl font-bold">{monthsPhrase(time.min)}</p>{" "}
                {trend ? (
                  <p className="mt-3">
                    <TrendChip trend={trend} />
                  </p>
                ) : null}{" "}
                <p className="mt-3 max-w-xs text-base leading-relaxed text-soft">{keepWhole("USCIS finished 8 in 10 OPT and STEM OPT cases within this, over the past six months.")}</p>
              </div>{" "}
              {line ? (
                <LineChart
                  points={line.points.map(([date, value]) => ({ date, value }))}
                  label={line.label}
                  noun="months"
                  valueName="Months"
                  format={tenths}
                  dateLabel={(d) => shortDate(d) ?? d}
                  axisDateLabel={(d) => monthTick(d.slice(0, 7)) ?? d}
                  xTicks={4}
                />
              ) : null}
            </div>{" "}
            <details className="group/fold mt-4 max-w-3xl border-y border-border/25">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 text-base font-bold [&::-webkit-details-marker]:hidden">
                {"Email me when this changes "}
                <FoldCaret />
              </summary>{" "}
              <PostedFollowForm form="I-765" source="opt-tracker" className="pb-6" />
            </details>
          </>
        ) : (
          <p className="max-w-2xl text-base leading-relaxed">
            USCIS&apos;s current times are on{" "}
            <a href={PROCESSING_TIMES_SOURCE_URL} {...outside} className="link">
              its processing-times page
            </a>
            .
          </p>
        )}
      </PageSection>{" "}

      {newest ? (
        <PageSection id="quarters" title="How many are waiting" lede={`At the end of ${quarterLabel(newest.fy, newest.quarter)}.`}>
          {counts.length > 0 ? (
            <dl className="mb-8 grid grid-cols-2 gap-x-6 gap-y-5 sm:flex sm:gap-x-16 [&>*]:min-w-0">
              {counts.map((c) => (
                <div key={c.key}>
                  <dt className="text-base text-soft">{`${c.label} `}</dt>{" "}
                  <dd>
                    <span className="block font-heading text-4xl font-bold tabular-nums">{c.value}</span>{" "}
                    {c.trend ? <TrendChip trend={c.trend} className="mt-2" /> : null}
                  </dd>{" "}
                </div>
              ))}
            </dl>
          ) : null}{" "}
          <SearchParamsBoundary>
            <OptWorkPermits quarters={quarters} search={searchOn()} />
          </SearchParamsBoundary>
        </PageSection>
      ) : null}{" "}

      <PageSection id="more" title="More on OPT">
        <LinkRows rows={more} className="max-w-3xl" />{" "}
        {rule ? (
          <details id="rule" className="group/fold max-w-3xl border-b border-border/25">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 [&::-webkit-details-marker]:hidden">
              <span className="min-w-0">
                <span className="block text-base font-bold">Is DHS changing OPT?</span>{" "}
                <span className="block text-base text-soft">{keepWhole(standing(rule, today))}</span>
              </span>{" "}
              <FoldCaret />
            </summary>{" "}
            <div className="pb-6 pt-2">
              <RuleCard as="div" rule={rule} today={today} />
            </div>
          </details>
        ) : null}
      </PageSection>{" "}

      <section className="mt-12" aria-labelledby="faq-h" id="questions">
        <h2 id="faq-h" className="font-heading text-2xl font-bold">
          Questions
        </h2>{" "}
        <FaqList items={faqs} />
      </section>{" "}

      <DataProvenance datasets={["uscis-posted-times", "uscis-i765-categories"]} />
    </div>
  );
}
