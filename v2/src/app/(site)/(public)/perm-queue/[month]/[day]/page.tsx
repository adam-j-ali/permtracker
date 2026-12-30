import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { NextTool } from "@/components/tools/NextTool";
import { DataProvenance } from "@/components/data/DataProvenance";
import { FiledOnDay } from "@/components/queue/FiledOnDay";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { getDayPage } from "@/lib/db/filingDay";
import { getFilingsByDay } from "@/lib/db/filingsByDay";
import { softFail } from "@/lib/softRead";
import { filingDayOf } from "@/lib/filingDay";
import { filingMonthHref } from "@/lib/universalQuery";
import { FILING_PROGRAMS, type FilingProgram } from "@/lib/filingsByDay";
import { formatInt } from "@/lib/format";
import { easternDay, MS_PER_DAY } from "@convex/lib/time";
import { longDate, monthYear, weekdayName } from "@convex/lib/months";
import { IntentLink } from "@/components/ui/intent-link";
import { keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";

/**
 * One filing day: every PERM case, wage request, H-1B LCA and H-2A, H-2B and CW-1 filing DOL's
 * record holds for it, live and published together, with each one's status today (owner, Oct 27
 * 2026: open a month down to the cases; Nov 5 2026: every program, both sources). Reached from a
 * filing month's chart by day and from /filings-by-day. Thousands of these exist, each a small list, so they stay
 * out of the sitemap and robots.txt keeps crawlers off them; the month pages are the ones
 * worth indexing.
 *
 * Statuses move with every sweep, so a page holds for six hours.
 */
export const revalidate = 21600;

export async function generateStaticParams(): Promise<{ month: string; day: string }[]> {
  return [];
}

type Params = { month: string; day: string };

const dayOf = (p: Params) => filingDayOf(p.month, p.day, easternDay());
const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + days * MS_PER_DAY).toISOString().slice(0, 10);
const href = (iso: string) => `/perm-queue/${iso.slice(0, 7)}/${iso.slice(8, 10)}`;

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const day = dayOf(await params);
  if (!day) notFound();
  const title = `Filed ${longDate(day)}: PERM, PWD, H-1B`;
  return withSocialCard({
    title,
    description: `Every PERM case, wage request and H-1B LCA filed on ${longDate(day)}, with each one's status at DOL today and how many PERM cases still wait.`,
    alternates: { canonical: href(day) },
    robots: { index: false, follow: true },
    openGraph: { ...openGraphBase, title: `${title} | PERM Tracker`, url: href(day) },
  }, "perm-queue");
}

export default async function FiledOnDayPage({ params }: { params: Promise<Params> }) {
  const day = dayOf(await params);
  if (!day) notFound();
  const [{ perm, pwd, pwdCount, capped, checked }, doc] = await Promise.all([getDayPage(day), getFilingsByDay().catch(softFail("filings_by_day", null))]);
  const dayLabel = longDate(day) ?? day;
  const waiting = perm.filter((c) => !c.final).length;
  // The day's counts from the filings document, for the tabs that load on demand.
  const counts: Partial<Record<FilingProgram, number>> = {};
  for (const p of FILING_PROGRAMS) {
    const row = doc?.programs[p].days.find((d) => d.day === day);
    if (doc) counts[p] = row?.filed ?? 0;
  }
  // Counted now, by the list's own rule: the document is as old as its last build.
  counts.pwd = pwdCount;
  const before = shift(day, -1);
  const after = shift(day, 1);
  const monthHref = filingMonthHref(day.slice(0, 7), easternDay());

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <header>
        <p className="text-base text-soft">{weekdayName(day)}</p>{" "}
        <PagePicture name="date" />{" "}
        <h1 className={PAGE_TITLE}>Filed {dayLabel}</h1>{" "}
        {perm.length > 0 && !capped ? (
          <p className="mt-4 max-w-2xl text-lg leading-relaxed" data-answer="">
            {waiting > 0
              ? `PERM cases filed on ${dayLabel}: ${formatInt(perm.length)}, with ${formatInt(waiting)} still waiting at DOL.`
              : `PERM cases filed on ${dayLabel}: ${formatInt(perm.length)}, none still waiting at DOL.`}
          </p>
        ) : null}{" "}
        <p className="mt-3 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          Every case DOL&apos;s record holds for this filing day, from its live case-status service and its published files, with each one&apos;s status today.
        </p>
      </header>{" "}
      <dl className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3 [&>*]:min-w-0">
        {[
          { label: "PERM cases filed", value: formatInt(perm.length) },
          { label: "PERM still waiting at DOL", value: formatInt(waiting) },
          { label: "Wage requests filed", value: formatInt(pwdCount) },
          { label: "H-1B LCAs filed", value: counts.lca === undefined ? "Not counted" : formatInt(counts.lca) },
        ].map((f) => (
          <div key={f.label} className="bg-tint p-3 sm:p-4">
            <dt className="text-sm text-soft">{keepWhole(f.label)}</dt>{" "}
            <dd className="m-0 mt-1 font-heading text-2xl font-bold tabular-nums sm:text-3xl">{f.value}</dd>
          </div>
        ))}
      </dl>{" "}
      {waiting > 0 ? <NextTool href={`/perm-queue/${day.slice(0, 7)}`}>See where DOL is with this month</NextTool> : null}{" "}
      <section aria-label="The cases" className="mt-10">
        {/* The list reads its filters from the address, so it needs a boundary whose fallback is the list itself. */}
        <SearchParamsBoundary>
          <FiledOnDay perm={perm} pwd={pwd} dayLabel={dayLabel} day={day} counts={counts} checked={checked} />
        </SearchParamsBoundary>
        {capped ? <p className="mt-4 text-sm text-soft">This day holds more cases than the list shows. The list has the first of them, by employer.</p> : null}
      </section>{" "}
      <nav aria-label="Other days" className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-2 border-t-2 border-border pt-6">
        <IntentLink href={href(before)} className="link inline-flex min-h-11 items-center gap-1.5">
          <ArrowLeftIcon aria-hidden="true" className="size-4" weight="bold" /> {longDate(before)}
        </IntentLink>{" "}
        {after <= easternDay() ? (
          <IntentLink href={href(after)} className="link inline-flex min-h-11 items-center gap-1.5">
            {longDate(after)} <ArrowRightIcon aria-hidden="true" className="size-4" weight="bold" />
          </IntentLink>
        ) : null}{" "}
        {monthHref ? (
          <IntentLink href={monthHref} className="link inline-flex min-h-11 items-center sm:ml-auto">
            All of {monthYear(day.slice(0, 7))}
          </IntentLink>
        ) : null}
      </nav>
      <DataProvenance datasets={["perm-case-status", "pwd-status", "lca-status", "seasonal-status", "perm-cases", "pw-disclosure", "lca-disclosure"]} />
    </div>
  );
}
