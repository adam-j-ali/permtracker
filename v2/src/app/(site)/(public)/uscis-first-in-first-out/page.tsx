/**
 * /uscis-first-in-first-out: whether USCIS works in the order people filed, answered for the reader's own form and
 * filing month: of everyone filed that month who was still waiting, how many were approved in the last weeks. Every
 * figure is counted each night from the cases we look at again (scripts/lib_open_odds.py, src/lib/openOdds.ts).
 */

import type { Metadata } from "next";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { DataProvenance } from "@/components/data/DataProvenance";
import { FoldCaret } from "@/components/data/Fold";
import { LinkRows, type LinkRow } from "@/components/data/LinkRows";
import { PageSection } from "@/components/data/PageSection";
import { CrumbData } from "@/components/seo/CrumbData";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { SITE_URL } from "@/lib/constants/site";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { KeepWhole } from "@/components/ui/keep-whole";
import { CaveatFold } from "@/components/ui/note";
import { PagePicture } from "@/components/ui/page-picture";
import { I130CategoryNote } from "@/components/uscis/I130Categories";
import { OpenOdds } from "@/components/uscis/OpenOdds";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { getOpenOdds } from "@/lib/db/uscisDecisions";
import { formatInt } from "@/lib/format";
import { formOdds, OPEN_ODDS_PATH, orderLine, runWords, spanDays, type FormOdds } from "@/lib/openOdds";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { getFAQPageSchema } from "@/lib/structuredData";
import { FORM_PAGES } from "@/lib/uscisForms";
import { formatShareOf } from "@convex/lib/format";
import { longDate } from "@convex/lib/months";
import { FLOORS } from "@/lib/floors";

const TITLE = "Is USCIS First In, First Out? Your Real Odds";
const DESCRIPTION =
  "Pick your USCIS form and the month you filed: how many people who filed then and were still waiting got approved in the last four weeks.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: OPEN_ODDS_PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: OPEN_ODDS_PATH },
  },
  "uscis-first-in-first-out",
);

// The nightly load expires this page; a day bounds it otherwise.
export const revalidate = 86400;

/** The forms the picker offers, most asked about first; the rest that have figures follow. */
const FIRST = ["I-485", "I-130", "N-400", "I-140", "I-765", "I-131", "I-751"];

/** What can hold one case while newer ones move. A status names none of them, so the page never says which is the reader's. */
const REASONS: readonly LinkRow[] = [
  { href: "/visa-bulletin", title: "No visa number yet", note: "Its category and country are still behind the cutoff." },
  { href: "/uscis-rfe-rates", title: "Evidence", note: "USCIS asked for more, or is still reading the answer." },
  { href: "/i485-by-field-office", title: "An interview", note: "It needs one that isn't scheduled yet." },
  { href: "/guides/uscis-hold-by-country", title: "The country hold", note: "Cases from 39 countries were held from December 2025 until courts ended it in 2026." },
];

const NEXT: readonly LinkRow[] = [
  { href: "/tools/uscis-case-inquiry", title: "See when you can ask USCIS about it" },
  { href: "/guides/waited-over-a-year-for-uscis", title: "After a long wait, step by step" },
  { href: "/guides/uscis-congressional-inquiry", title: "Ask your member of Congress" },
  { href: "/blog/uscis-myths-checked", title: "Nine more things people believe, checked" },
];

/** The forms' list shows this many before the rest fold. */
const FORMS_OPEN = 6;

/** One form's two bars: its fastest three filing months over the same months a year earlier, on one scale. */
function FormBars({ f, top }: { f: FormOdds; top: number }) {
  const bars = [
    { run: f.best, fill: "bg-chart-green" },
    ...(f.yearOlder ? [{ run: f.yearOlder, fill: "bg-chart-blue" }] : []),
  ];
  return (
    <li className="border-b border-border/25">
      <IntentLink href={`${OPEN_ODDS_PATH}?form=${f.form}`} className="group/row grid min-h-14 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:grid-cols-[6rem_minmax(0,1fr)]">
        <span className="text-base font-bold group-hover/row:underline">{f.form}</span>{" "}
        <span className="grid gap-1">
          {bars.map((b) => (
            <span key={b.run.from} className="grid grid-cols-[minmax(0,1fr)_3.5rem] items-center gap-2">
              <span className="sr-only">{`approved of those filed ${runWords(b.run)}: `}</span>{" "}
              <span aria-hidden="true" className={`block h-3 ${b.fill}`} style={{ width: `${Math.max(0.5, (100 * b.run.approved) / b.run.waiting / top * 100).toFixed(1)}%` }} />{" "}
              <span className="text-right font-mono text-sm font-bold tabular-nums">{b.run.approved ? formatShareOf(b.run.approved, b.run.waiting) : "None"}</span>{" "}
            </span>
          ))}
        </span>
      </IntentLink>{" "}
    </li>
  );
}

export default async function FirstInFirstOutPage() {
  const doc = await getOpenOdds().catch(softFail("uscis-first-in-first-out.getOpenOdds", null));
  const got = doc ? Object.keys(doc.forms).flatMap((f) => formOdds(doc, f) ?? []) : [];
  const forms: FormOdds[] = [...FIRST.flatMap((f) => got.find((g) => g.form === f) ?? []), ...got.filter((g) => !FIRST.includes(g.form))];
  const lead = forms[0];
  const day = (iso: string) => longDate(iso) ?? iso;
  const pageOf = new Map(FORM_PAGES.map((p) => [p.form as string, `/uscis-processing-times/${p.slug}`]));
  const share = (r: { approved: number; waiting: number }) => r.approved / r.waiting;
  const ranked = [...forms].sort((a, b) => share(b.best) - share(a.best));
  const top = ranked[0] ? 100 * share(ranked[0].best) : 0;
  const order = lead && orderLine(lead);
  const faqs = [
    {
      q: "Does USCIS process cases in the order they were received?",
      a: order && doc ? `Not strictly. From ${day(doc.from)} to ${day(doc.to)}, ${order} USCIS's own page says many factors decide how fast a case moves.` : "Not strictly. USCIS's own page says many factors decide how fast a case moves.",
    },
    {
      q: "Why was someone who filed after me approved first?",
      a: "Cases of one form go to different offices and wait on different things: a visa number, an interview, an answer to a request for evidence. A newer case with nothing left to wait for can be decided before an older one that's waiting on any of them.",
    },
    {
      q: "Does a long wait mean my case will be denied?",
      a: "No. A wait isn't a decision either way. It can mean the case is waiting on something, so ask USCIS once your inquiry date has passed.",
    },
  ];
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={getFAQPageSchema(faqs.map(({ q, a }) => ({ question: q, answer: a })))} />
      {doc ? (
        <JsonLdScript
          schema={datasetSchemaFor(SITE_URL, ["uscis-sample"], {
            name: "USCIS cases approved in the last four weeks, by form and filing month",
            description: DESCRIPTION,
            url: `${SITE_URL}${OPEN_ODDS_PATH}`,
          })}
        />
      ) : null}
      <CrumbData path={OPEN_ODDS_PATH} name="First in, first out?" />
      <header className="pt-10 sm:pt-12">
        <PagePicture name="queue" />{" "}
        <h1 className={PAGE_TITLE}>Is USCIS first in, first out?</h1>{" "}
        <p className="mt-3 max-w-2xl text-lg leading-relaxed">Not strictly. Many people who filed later are approved first. Pick your form and month to see it.</p>
      </header>{" "}
      {doc && lead ? (
        <>
          <section aria-label="Your form and month" className="mt-6">
            <SearchParamsBoundary>
              <OpenOdds span={{ from: doc.from, to: doc.to }} forms={forms.map((f) => ({ ...f, page: pageOf.get(f.form) }))} />
            </SearchParamsBoundary>{" "}
            {forms.some((f) => f.form === "I-130") ? <I130CategoryNote className="mt-3" /> : null}
          </section>{" "}
          <StageClosingBox stage="i485" source="uscis-first-in-first-out" className="mt-8 max-w-5xl" />{" "}
          <PageSection id="by-form" title="Every form" className="mt-12">
            <ul aria-label="Key" className="flex flex-col gap-1 text-base sm:flex-row sm:gap-6">
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-block size-3.5 shrink-0 bg-chart-green" />
                {"The three filing months moving fastest "}
              </li>{" "}
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-block size-3.5 shrink-0 bg-chart-blue" />
                {"The same months a year earlier "}
              </li>
            </ul>{" "}
            <ul className="mt-3 max-w-3xl border-t border-border/25">
              {ranked.slice(0, FORMS_OPEN).map((f) => (
                <FormBars key={f.form} f={f} top={top} />
              ))}
            </ul>{" "}
            {ranked.length > FORMS_OPEN ? (
              <details className="group/fold max-w-3xl">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-3 text-base font-bold [&::-webkit-details-marker]:hidden">
                  {`${ranked.length - FORMS_OPEN} more forms `}
                  <FoldCaret />
                </summary>{" "}
                <ul>
                  {ranked.slice(FORMS_OPEN).map((f) => (
                    <FormBars key={f.form} f={f} top={top} />
                  ))}
                </ul>
              </details>
            ) : null}
          </PageSection>{" "}
        </>
      ) : (
        <>
        <p className="mt-6 max-w-2xl border-2 border-border bg-card p-5 text-base leading-relaxed">
          We couldn&apos;t read this week&apos;s counts. <Link href="/uscis-processing-times" className="link">Every form&apos;s processing time</Link> has its own page meanwhile.
        </p>{" "}
        <StageClosingBox stage="i485" source="uscis-first-in-first-out" className="mt-6 max-w-5xl" />
        </>
      )}{" "}
      <div className="grid grid-cols-1 gap-x-12 lg:grid-cols-2 [&>*]:min-w-0">
        <PageSection id="why" title="What can hold a case up" className="mt-12">
          <LinkRows rows={REASONS} />
        </PageSection>{" "}
        <PageSection id="what-to-do" title="What you can do" className="mt-12">
          <LinkRows rows={NEXT} />
        </PageSection>
      </div>{" "}
      <PageSection id="questions" title="Questions" className="mt-12">
        <FaqList items={faqs} />
      </PageSection>{" "}
      {doc ? (
        <CaveatFold title="How we count this" className="mt-10">
          <p>
            <KeepWhole>
              {`This counts the ${formatInt(spanDays(doc))} days from ${day(doc.from)} to ${day(doc.to)} for the open cases in our sample. A case is in it if it was still waiting when those days began. The month a case was filed comes from the received dates around its number.`}
            </KeepWhole>
          </p>{" "}
          <p className="mt-2">
            It&apos;s a record of what happened, and it can&apos;t say what will happen to one case. A month with fewer than {FLOORS.share.min} waiting cases isn&apos;t shown.
          </p>
        </CaveatFold>
      ) : null}{" "}
      <DataProvenance datasets={["uscis-sample"]} />
    </div>
  );
}
