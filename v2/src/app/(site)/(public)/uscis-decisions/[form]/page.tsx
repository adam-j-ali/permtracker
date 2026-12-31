/**
 * /uscis-decisions/i-485: how many of one form USCIS has approved this month, day by day, beside USCIS's own count for
 * the last whole month, and which filing months the approvals came from. The form's processing-time page says how long
 * a case takes; /uscis-decisions lists one day's cases. This page answers "how is this month going, and is it my turn".
 *
 * The nightly history load writes the figures and expires the page (api/revalidate-uscis-sample).
 */

import { ShareFormDates } from "@/components/community/ShareFormDates";
import { CrumbData } from "@/components/seo/CrumbData";
import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { notFound } from "next/navigation";

import { api } from "@convex/_generated/api";
import { isMonthForm, MONTH_FORMS } from "@convex/lib/monthAlerts";
import { formFollow } from "@/lib/monthFollow";
import { longDate, monthYear } from "@convex/lib/months";
import { easternDay } from "@convex/lib/time";
import { I130CategoryNote } from "@/components/uscis/I130Categories";
import { DataProvenance } from "@/components/data/DataProvenance";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { KeepWhole } from "@/components/ui/keep-whole";
import { MonthFollowForm } from "@/components/uscis/MonthFollowForm";
import { DecisionLetters } from "@/components/uscis/DecisionLetters";
import { DecisionsOverTime } from "@/components/uscis/DecisionsOverTime";
import { MonthAnswer, MonthDays, WhoseTurnNow } from "@/components/uscis/MonthSoFar";
import { PaceNote } from "@/components/uscis/PaceNote";
import { MovesByDay } from "@/components/uscis/MovesByDay";
import { WeekAgainstLast, WeekLine } from "@/components/uscis/WeekAgainstLast";
import { WeeklyWaits } from "@/components/uscis/WeeklyWaits";
import { SITE_URL } from "@/lib/constants/site";
import { queryStatic } from "@/lib/convexStatic";
import { offersPremium } from "@/lib/uscisPremium";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { decisionsReach } from "@/lib/decisionsOverTime";
import { getDailyMoves, getDecisionForms, getDecisionLetters, getFormDecisions, getFormPace, getMonthSoFar, getTwoWeeks, getWeeklyWaits } from "@/lib/db/uscisDecisions";
import { getUscisMonthly } from "@/lib/db/uscisMonthly";
import { getSampleMonths, getSampleRfe } from "@/lib/db/uscisSample";
import { evidenceShares } from "@/lib/rfeSample";
import { paceOf } from "@/lib/formPace";
import { openGraphBase } from "@/lib/openGraphBase";
import { getFAQPageSchema } from "@/lib/structuredData";
import { withSocialCard } from "@/lib/socialCard";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { softFail } from "@/lib/softRead";
import { trackerHref } from "@/lib/uscisFormFaces";
import { formPage } from "@/lib/uscisForms";
import { COUNTED_CASES, monthPace, officialMonth, paceSentence, turnSentence, whoseTurn } from "@/lib/uscisMonthPace";
import { formMonthRow } from "@/lib/uscisMonthShare";
import { WEEKLY_WAITS_ID, waitsOf } from "@/lib/weeklyWaits";
import { CARD_TITLE, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import { PostedDecided } from "@/components/uscis/PostedDecided";
import { getPostedDecided } from "@/lib/db/postedDecided";

export const revalidate = 86400;
export const dynamicParams = false;

type Params = Promise<{ form: string }>;

export function generateStaticParams(): { form: string }[] {
  return MONTH_FORMS.map((f) => ({ form: f.toLowerCase() }));
}

const titleOf = (form: string) => `${form} Approvals This Month, by Day`;
const descriptionOf = (form: string) =>
  `How many ${form}s USCIS has approved this month, day by day, beside its own count for last month, and the filing months being approved now.`;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const page = formPage((await params).form);
  if (!page) notFound();
  const path = `/uscis-decisions/${page.slug}`;
  const title = titleOf(page.form);
  const description = descriptionOf(page.form);
  return withSocialCard(
    { title, description, alternates: { canonical: path }, openGraph: { ...openGraphBase, title: `${title} | PERM Tracker`, description, url: path } },
    "uscis-decisions",
  );
}

const NEXT = "inline-flex min-h-11 items-center border-2 border-foreground px-4 text-base font-semibold";

export default async function FormApprovalsPage({ params }: { params: Params }) {
  const page = formPage((await params).form);
  if (!page || !isMonthForm(page.form)) notFound();
  const { form, slug } = page;
  const [doc, monthly, weeks, sample, followOpen, overTime, allWaits, paces, moves, countedForms, rfe, letters, postedDecidedData] = await Promise.all([
    // Throws on a failed read, so the page keeps its last good render.
    getMonthSoFar(),
    getUscisMonthly().catch(softFail("uscis-decisions/[form].monthly", null)),
    getTwoWeeks().catch(softFail("uscis-decisions/[form].weeks", null)),
    getSampleMonths().catch(softFail("uscis-decisions/[form].sample", null)),
    queryStatic(api.monthAlerts.isOpen, {}, revalidate).catch(softFail("uscis-decisions/[form].followOpen", false)),
    getFormDecisions(form).catch(softFail("uscis-decisions/[form].overTime", null)),
    getWeeklyWaits().catch(softFail("uscis-decisions/[form].waits", null)),
    getFormPace().catch(softFail("uscis-decisions/[form].pace", null)),
    getDailyMoves().catch(softFail("uscis-decisions/[form].moves", null)),
    getDecisionForms().catch(softFail("uscis-decisions/[form].forms", [])),
    getSampleRfe().catch(softFail("uscis-decisions/[form].rfe", null)),
    getDecisionLetters().catch(softFail("uscis-decisions/[form].letters", null)),
    getPostedDecided(form).catch(softFail("uscis-decisions/[form].posted", null)),
  ]);
  const waits = waitsOf(allWaits, form);
  const stopped = paceOf(paces, form, easternDay());
  const pace = monthPace(doc, form);
  const turn = whoseTurn(doc, form);
  const official = officialMonth(monthly, form);
  const follow = followOpen && sample ? formFollow(sample, form) : null;
  const linked = new Set(sample ? (turn?.months ?? []).map((m) => m.month).filter((m) => formMonthRow(sample, form, m)) : []);
  const path = `/uscis-decisions/${slug}`;
  const faqs = [
    ...(pace ? [{ q: `How many ${form}s has USCIS approved this month?`, a: paceSentence(pace, longDate(pace.to) ?? pace.to) }] : []),
    ...(turn ? [{ q: `Which ${form}s is USCIS approving now?`, a: turnSentence(turn) }] : []),
  ];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 pt-10 sm:px-6 sm:pb-16 sm:pt-12">
      <CrumbData path={path} name={`${form} approvals this month`} />{" "}
      {pace ? (
        <JsonLdScript
          schema={datasetSchemaFor(SITE_URL, ["uscis-sample"], {
            name: `${form} approvals in ${monthYear(pace.month)}, by day and filing month`,
            description: [paceSentence(pace, longDate(pace.to) ?? pace.to), turn ? turnSentence(turn) : ""].join(" ").trim(),
            url: `${SITE_URL}${path}`,
            dateModified: pace.to,
            variableMeasured: [`${form} approvals per day`, `${form} denials per day`, "Month the case was filed"],
          })}
        />
      ) : null}
      <header className="max-w-3xl">
        <PagePicture name="date" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{`${form} approvals this month`}</KeepWhole>
        </h1>{" "}
        <p className="mt-3 text-lg leading-relaxed text-muted-foreground">
          <KeepWhole>{pace ? `How many ${form}s USCIS approved in ${monthYear(pace.month)}, by the day on its own notice.` : `How many ${form}s USCIS approves, by the day on its own notice.`}</KeepWhole>
        </p>
      </header>{" "}
      {stopped ? <PaceNote form={form} pace={stopped} className="mt-6" /> : null}{" "}
      {form === "I-130" ? <I130CategoryNote className="mt-4" /> : null}{" "}
      {pace ? (
        <MonthAnswer pace={pace} official={official}>
          <WeekLine doc={weeks} form={form} />
        </MonthAnswer>
      ) : (
        <p className="mt-8 max-w-2xl border-2 border-border bg-card p-5 text-base">
          The month has just begun, so there are too few approvals to count.{" "}
          <IntentLink href="/uscis-decisions" className="link">
            See the last days, case by case
          </IntentLink>
          .
        </p>
      )}{" "}
      <section aria-labelledby="yours-title" className="mt-12 max-w-3xl">
        <h2 id="yours-title" className={SECTION_TITLE}>
          Waiting on yours?
        </h2>{" "}
        <p className="mt-2 text-base leading-relaxed">Check your receipt number and we&apos;ll email you when its status changes. It&apos;s free.</p>{" "}
        <p className="mt-4 flex flex-wrap gap-3">
          <Link href={trackerHref(form) ?? "/uscis-case-status"} className={`${NEXT} bg-primary text-primary-foreground`}>
            Check my receipt
          </Link>{" "}
          <IntentLink href={`/uscis-processing-times/${slug}`} className={`${NEXT} bg-card hover:bg-tint`}>
            <KeepWhole>{`How long an ${form} takes`}</KeepWhole>
          </IntentLink>
        </p>{" "}
        {follow ? (
          <MonthFollowForm forms={[follow]} source="uscis-month-so-far" className="mt-6 border-2 border-border bg-card p-5" />
        ) : null}
      </section>{" "}
      {turn && doc ? <WhoseTurnNow form={form} slug={slug} month={doc.month} turn={turn} linked={linked} pace={pace} address={`${SITE_URL}${path}`} premium={offersPremium(form)} /> : null}{" "}
      {overTime && decisionsReach(overTime) ? (
        <section id="any-time" aria-labelledby="any-time-title" className="mt-12 scroll-mt-24">
          <h2 id="any-time-title" className={SECTION_TITLE}>
            <KeepWhole>{`${form} approvals over any time`}</KeepWhole>
          </h2>{" "}
          <div className="mt-4">
            <SearchParamsBoundary>
              <DecisionsOverTime standing={overTime} others={countedForms} evidence={evidenceShares(rfe)} />
            </SearchParamsBoundary>
          </div>
        </section>
      ) : null}{" "}
      {pace ? <MonthDays pace={pace} official={official} /> : null}{" "}
      {postedDecidedData ? <PostedDecided form={form} data={postedDecidedData} className="mt-12" /> : null}{" "}
      <MovesByDay doc={moves} form={form} className="mt-12" />{" "}
      <DecisionLetters doc={letters} rfe={rfe} form={form} className="mt-12" />{" "}
      <WeekAgainstLast doc={weeks} form={form} className="mt-12" />{" "}
      {waits ? (
        <section id={WEEKLY_WAITS_ID} aria-labelledby={`${WEEKLY_WAITS_ID}-title`} className="mt-12 scroll-mt-24">
          <SearchParamsBoundary>
            <WeeklyWaits waits={waits} />
          </SearchParamsBoundary>
        </section>
      ) : null}{" "}
      <ShareFormDates form={form} className="mt-12" />{" "}
      {faqs.length ? (
        <section aria-labelledby="faq-title" className="mt-12 max-w-3xl">
          <JsonLdScript schema={getFAQPageSchema(faqs)} />{" "}
          <h2 id="faq-title" className={SECTION_TITLE}>
            FAQs
          </h2>{" "}
          <FaqList items={faqs} openFirst={false} />
        </section>
      ) : null}{" "}
      <section aria-labelledby="how-title" className="mt-12 max-w-3xl">
        <h2 id="how-title" className={CARD_TITLE}>
          How we count
        </h2>{" "}
        <p className="mt-2 text-base leading-relaxed">
          {`We count ${COUNTED_CASES}. We count an approval on the day its notice gives. We don't check every case, and the newest days are still filling. USCIS reports its own total for a month about three weeks after it ends.`}
        </p>{" "}
        <p className="mt-2 text-base">
          <IntentLink href="/uscis-decisions" className="link inline-flex min-h-11 items-center">
            See each day&apos;s decisions, case by case
          </IntentLink>
        </p>
      </section>{" "}
      <DataProvenance datasets={postedDecidedData ? ["uscis-sample", "uscis-posted-times"] : ["uscis-sample"]} className="mt-10" />
    </div>
  );
}
