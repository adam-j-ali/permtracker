import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { HourglassMediumIcon, StudentIcon } from "@phosphor-icons/react/ssr";

import { RuleCard } from "@/components/policy/RulePipeline";
import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { PageSection } from "@/components/data/PageSection";
import { CrumbData } from "@/components/seo/CrumbData";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { UscisReceiptForm } from "@/components/tools/UscisReceiptForm";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { OptWorkPermits } from "@/components/uscis/OptWorkPermits";
import { PostedFollowForm } from "@/components/uscis/PostedFollowForm";
import { PostedLineFigure } from "@/components/uscis/PostedLineFigure";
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
import { standing, type RuleRecord } from "@convex/lib/ruleSteps";
import { easternDay } from "@convex/lib/time";

/**
 * "OPT tracker". The first screen is USCIS's posted time for the OPT and STEM OPT work permit, category (c)(3), and how
 * many were waiting at the end of the newest quarter; then the receipt check, the posted time over the years, the
 * quarterly counts, the dates a student keeps, DHS's planned rule on practical training and who hires students. Every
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
const outside = { target: "_blank", rel: "noopener noreferrer" } as const;

const DATES = [
  { href: "/tools/cap-gap-calculator", label: "Cap-gap and OPT days" },
  { href: "/tools/ead-extension", label: "Was my work permit extended?" },
  { href: "/h1b-lottery-odds", label: "H-1B lottery odds" },
] as const;

const CARD = "object flex min-h-[44px] items-center p-4 font-semibold hover:bg-tint";

/** The two main (c)(3) kinds waiting when the newest quarter ended, each against the quarter before it. */
function waiting(quarters: OptQuarter[]) {
  const newest = quarters.at(-1);
  if (!newest) return [];
  const before = quarters.at(-2);
  return ([
    ["C03B", "Waiting for OPT after graduating"],
    ["C03C", "Waiting for a STEM OPT extension"],
  ] as const).flatMap(([code, label]) => {
    const now = newest.kinds[code]?.pending ?? null;
    if (now === null) return [];
    const was = before?.kinds[code]?.pending ?? null;
    const trend = before ? countVs(now, was, quarterLabel(before.fy, before.quarter), "fewer") : undefined;
    return [{ key: code, label, value: formatInt(now), note: `At the end of ${quarterLabel(newest.fy, newest.quarter)}.`, trend }];
  });
}

/** The busiest employer on ICE's newest OPT list, in one sentence; null with no list. */
function busiest(lists: SevpList[]): string | null {
  const list = lists.find((l) => l.list === "opt" && l.year === lists[0]?.year);
  const top = list?.rows[0];
  return list && top ? `The busiest on ICE's ${list.year} list of OPT and STEM OPT employers: ${top.employer}, ${formatInt(top.total)} students.` : null;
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
  const figures = [
    ...(time
      ? [
          {
            key: "posted",
            label: "USCIS's posted time for OPT and STEM OPT, category (c)(3)",
            value: monthsPhrase(time.min),
            note: `USCIS's ${day(time.postedOn)} posting.`,
            trend: monthsVs(time.min, previous, "the posting before"),
          },
        ]
      : []),
    ...waiting(quarters),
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

      {figures.length > 0 ? (
        <FigureRow className="mt-6">
          {figures.map((f) => (
            <Fragment key={f.key}>
              <Figure
                kind="official"
                label={f.label}
                icon={f.key === "posted" ? <HourglassMediumIcon weight="bold" className="text-primary-text" /> : <StudentIcon weight="bold" className="text-primary-text" />}
                value={f.value}
                note={f.note}
                trend={f.trend}
              />{" "}
            </Fragment>
          ))}
        </FigureRow>
      ) : null}{" "}
      {!time ? (
        <p className="mt-6 max-w-2xl text-base leading-relaxed">
          USCIS&apos;s current times are on{" "}
          <a href={PROCESSING_TIMES_SOURCE_URL} {...outside} className="link">
            its processing-times page
          </a>
          .
        </p>
      ) : null}{" "}

      <PageSection id="track" title="Check your OPT status" lede="Type the receipt number from your I-765 notice to see where USCIS has it, and ask for an email when it moves.">
        <div className="max-w-3xl border-2 border-border bg-tint p-5 shadow-hard sm:p-6">
          <UscisReceiptForm compact />
        </div>{" "}
        <PostedFollowForm form="I-765" source="opt-tracker" className="mt-5 max-w-3xl border-2 border-border bg-card p-5" />
      </PageSection>{" "}

      {line ? (
        <PageSection id="times" title="How long USCIS says it takes">
          <div className="max-w-3xl">
            <PostedLineFigure line={line} />
          </div>
        </PageSection>
      ) : null}{" "}

      {newest ? (
        <PageSection id="quarters" title="Filed, approved and waiting, by quarter" lede={optLede(newest)}>
          <SearchParamsBoundary>
            <OptWorkPermits quarters={quarters} search={searchOn()} />
          </SearchParamsBoundary>
        </PageSection>
      ) : null}{" "}

      <PageSection id="dates" title="Dates to keep">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {DATES.map((l) => (
            <Fragment key={l.href}>
              <li>
                <Link href={l.href} className={CARD}>
                  {keepWhole(l.label)}
                </Link>{" "}
              </li>
            </Fragment>
          ))}
        </ul>
      </PageSection>{" "}

      {rule ? (
        <PageSection id="rule" title="Is DHS changing OPT?" lede={standing(rule, today)}>
          <div className="max-w-3xl">
            <RuleCard as="div" rule={rule} today={today} />{" "}
            <p className="mt-3 text-base">
              <Link href="/blog/opt-fee-proposal-2026" className="link inline-flex min-h-11 items-center font-bold">
                <span>DHS&apos;s separate proposal on OPT fees</span>
              </Link>
            </p>
          </div>
        </PageSection>
      ) : null}{" "}

      <PageSection id="employers" title="Who hires on OPT">
        <Link href="/opt-employers" className={`${CARD} max-w-3xl`}>
          {keepWhole(hires ?? "ICE's own lists of the employers with the most students on practical training")}
        </Link>
      </PageSection>{" "}

      <PageSection id="yours" title="Add your OPT dates">
        <Link href="/green-card-timelines" className={`${CARD} max-w-3xl`}>
          {keepWhole("Add your OPT or STEM OPT timeline")}
        </Link>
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
