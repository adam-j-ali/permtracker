/**
 * /uscis-first-in-first-out: whether USCIS works in the order people filed, answered for the reader's own form and
 * filing month: of everyone filed that month who was still waiting, how many were approved in the last weeks. Every
 * figure is counted each night from the cases we look at again (scripts/lib_open_odds.py, src/lib/openOdds.ts).
 */

import type { Metadata } from "next";
import Link from "next/link";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { PageSection } from "@/components/data/PageSection";
import { CrumbData } from "@/components/seo/CrumbData";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { KeepWhole } from "@/components/ui/keep-whole";
import { CaveatFold } from "@/components/ui/note";
import { PagePicture } from "@/components/ui/page-picture";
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
const REASONS = [
  { what: "No visa number is available for its category and country yet.", href: "/visa-bulletin", label: "Check your priority date" },
  { what: "USCIS is waiting on evidence it asked for, or still reading the answer.", href: "/uscis-rfe-rates", label: "Requests for evidence" },
  { what: "It needs an interview that hasn't been scheduled yet.", href: "/uscis-field-offices", label: "Field office times" },
  { what: "USCIS has paused decisions for people from some countries.", href: "/guides/immigrant-visa-interview-pause", label: "The countries listed" },
] as const;

const NEXT = [
  { href: "/tools/uscis-case-inquiry", label: "When you can ask USCIS about it" },
  { href: "/guides/waited-over-a-year-for-uscis", label: "What to do after a long wait, step by step" },
  { href: "/guides/uscis-congressional-inquiry", label: "Ask your member of Congress" },
] as const;

export default async function FirstInFirstOutPage() {
  const doc = await getOpenOdds().catch(softFail("uscis-first-in-first-out.getOpenOdds", null));
  const got = doc ? Object.keys(doc.forms).flatMap((f) => formOdds(doc, f) ?? []) : [];
  const forms: FormOdds[] = [...FIRST.flatMap((f) => got.find((g) => g.form === f) ?? []), ...got.filter((g) => !FIRST.includes(g.form))];
  const lead = forms[0];
  const day = (iso: string) => longDate(iso) ?? iso;
  const pageOf = new Map(FORM_PAGES.map((p) => [p.form as string, p.slug]));
  const bars: BarRow[] = [...forms].sort((a, b) => b.best.approved / b.best.waiting - a.best.approved / a.best.waiting).map((f) => ({
    key: f.form,
    label: f.form,
    sub: `Filed ${runWords(f.best)}`,
    value: (100 * f.best.approved) / f.best.waiting,
    text: formatShareOf(f.best.approved, f.best.waiting),
    tone: "green",
    ...(pageOf.has(f.form) ? { href: `/uscis-processing-times/${pageOf.get(f.form)}` } : {}),
  }));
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
      <CrumbData path={OPEN_ODDS_PATH} name="First in, first out?" />
      <header className="pt-10 sm:pt-12">
        <PagePicture name="queue" />{" "}
        <h1 className={PAGE_TITLE}>Is USCIS first in, first out?</h1>{" "}
        <p className="mt-3 max-w-2xl text-lg leading-relaxed">
          Not strictly. Pick your form and the month you filed to see how many people like you were just approved.
        </p>
      </header>{" "}
      {doc && lead ? (
        <>
          <section aria-label="Your form and month" className="mt-6">
            <SearchParamsBoundary>
              <OpenOdds span={{ from: doc.from, to: doc.to }} forms={forms} />
            </SearchParamsBoundary>
          </section>{" "}
          <PageSection id="by-form" title="Every form, side by side" className="mt-12">
            <p className="max-w-2xl text-base leading-relaxed">
              {`Of the cases waiting on ${day(doc.from)}, the share approved by ${day(doc.to)}, for the three filing months that moved fastest.`}
            </p>{" "}
            <BarRows rows={bars} label="Share approved for each form's fastest filing months" className="mt-4" />
          </PageSection>{" "}
        </>
      ) : (
        <p className="mt-6 max-w-2xl border-2 border-border bg-card p-5 text-base leading-relaxed">
          We couldn&apos;t read this week&apos;s counts. <Link href="/uscis-processing-times" className="link">Every form&apos;s processing time</Link> has its own page meanwhile.
        </p>
      )}{" "}
      <PageSection id="why" title="Why an older case can sit while newer ones move" className="mt-12">
        <p className="max-w-2xl text-base leading-relaxed">A case&apos;s status doesn&apos;t say which of these it&apos;s waiting on.</p>{" "}
        <ul className="mt-3 max-w-3xl divide-y divide-border/25">
          {REASONS.map((r) => (
            <li key={r.href} className="py-3 text-base leading-relaxed">
              {r.what}{" "}
              <Link href={r.href} className="link font-semibold">
                {r.label}
              </Link>{" "}
            </li>
          ))}
        </ul>
      </PageSection>{" "}
      <PageSection id="what-to-do" title="If others who filed with you are done" className="mt-12">
        <ul>
          {NEXT.map((n) => (
            <li key={n.href}>
              <Link href={n.href} className="link inline-flex min-h-11 items-center text-lg font-bold">
                {n.label}
              </Link>{" "}
            </li>
          ))}
        </ul>
      </PageSection>{" "}
      <PageSection id="questions" title="Questions" className="mt-12">
        <FaqList items={faqs} />
      </PageSection>{" "}
      {doc ? (
        <CaveatFold title="How we count this" className="mt-10">
          <p>
            <KeepWhole>
              {`We look at every open case in our sample on USCIS's Case Status page again and again. This counts the ${formatInt(spanDays(doc))} days from ${day(doc.from)} to ${day(doc.to)}, the last day we've finished checking. A case is in it if it was still waiting when those days began. The month a case was filed comes from the received dates around its number.`}
            </KeepWhole>
          </p>{" "}
          <p className="mt-2">
            It&apos;s a record of what happened, and it can&apos;t say what will happen to one case. A month with fewer than 100 waiting cases isn&apos;t shown.
          </p>
        </CaveatFold>
      ) : null}{" "}
      <DataProvenance datasets={["uscis-sample"]} />{" "}
      <StageClosingBox stage="uscis" source="data-page-end" className="mt-16" />
    </div>
  );
}
