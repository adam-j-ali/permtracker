import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { DataProvenance } from "@/components/data/DataProvenance";
import { MonthDays, type WageDayTally } from "@/components/queue/MonthDays";
import { keepWhole, KeepWhole } from "@/components/ui/keep-whole";
import { getFilingsByDay } from "@/lib/db/filingsByDay";
import { getPwdSummary, permScope } from "@/lib/db/pwdCases";
import { formatMonth } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { prettyStatus } from "@/lib/statusTone";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { pwdMonthOutcomes } from "@/lib/pwdBoardMonths";
import { softFail } from "@/lib/softRead";
import { withSocialCard } from "@/lib/socialCard";
import { ISO_MONTH_RE } from "@convex/lib/months";
import { easternDay } from "@convex/lib/time";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * One filing month of wage requests (/pwd-cases/2026-09): its days as a calendar, and how PERM's stand by our check.
 * Both come from documents the passes already store (perm_docs['filings_by_day'] and the wage-request summary), so the
 * page counts no table. The days count every kind of wage request but H-2B and CW-1, which are counted with the
 * seasonal programs; the standing is PERM's alone, and the page says which is which.
 */
export const revalidate = 1800;

export async function generateStaticParams(): Promise<{ month: string }[]> {
  return [];
}

async function monthData(month: string) {
  if (!ISO_MONTH_RE.test(month)) notFound();
  const days = (await getFilingsByDay())?.programs.pwd.days ?? [];
  const here = days.filter((d) => d.day.startsWith(month) && d.filed > 0);
  if (here.length === 0) notFound();
  const months = [...new Set(days.filter((d) => d.filed > 0).map((d) => d.day.slice(0, 7)))].sort();
  return { here, months };
}

export async function generateMetadata({ params }: { params: Promise<{ month: string }> }): Promise<Metadata> {
  const { month } = await params;
  await monthData(month);
  const label = formatMonth(month) ?? month;
  const title = `${label} Wage Requests: How Many Issued`;
  return withSocialCard({
    title,
    description: `Wage requests filed in ${label}, day by day: how many are closed, how many still wait, and each day's list of requests.`,
    alternates: { canonical: `/pwd-cases/${month}` },
    openGraph: { ...openGraphBase, title: `${title} | PERM Tracker`, url: `/pwd-cases/${month}` },
  }, "pwd-cases");
}

export default async function WageMonthPage({ params }: { params: Promise<{ month: string }> }) {
  const { month } = await params;
  const [{ here, months }, summary] = await Promise.all([
    monthData(month),
    getPwdSummary().then(permScope).catch(softFail("pwd-cases/[month]/page.summary", null)),
  ]);
  const label = formatMonth(month) ?? month;
  const tallies: Record<string, WageDayTally> = {};
  let filed = 0;
  let waiting = 0;
  for (const d of here) {
    tallies[d.day] = { filed: d.filed, waiting: d.waiting, decided: d.filed - d.waiting };
    filed += d.filed;
    waiting += d.waiting;
  }
  const outcomes = pwdMonthOutcomes(summary?.perm, month);
  // The requests still open, split by the status DOL shows: in process and waiting on an employer's answer are
  // different waits. The biggest first.
  const open = Object.entries(summary?.perm?.openByMonth[month] ?? {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  const at = months.indexOf(month);
  const before = months[at - 1];
  const after = months[at + 1];

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-12 sm:px-6 sm:pb-16">
      <header className="pt-10 sm:pt-12">
        <PagePicture name="month" />{" "}
        <h1 className={PAGE_TITLE}>{`Wage requests filed in ${label}`}</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          <KeepWhole>
            {`DOL's record holds ${formatInt(filed)} wage requests filed in ${label}. It still has ${formatInt(waiting)}, and the other ${formatInt(filed - waiting)} are closed: issued, denied, withdrawn or returned.`}
          </KeepWhole>
        </p>
      </header>{" "}
      <section aria-labelledby="by-day-title" className="mt-10">
        <h2 id="by-day-title" className="font-heading text-2xl font-bold">
          Each filing day
        </h2>{" "}
        <p className="mt-2 text-base leading-relaxed">
          The figure on a day is how many of its requests DOL still has. Open a day to see each request.
        </p>{" "}
        <div className="mt-4">
          <MonthDays program="pwd" month={month} days={tallies} today={easternDay()} />
        </div>{" "}
        <p className="mt-3 text-sm text-soft">
          <KeepWhole>Every kind of wage request except H-2B and CW-1, which are counted with the seasonal programs.</KeepWhole>
        </p>
      </section>{" "}
      {outcomes ? (
        <section aria-labelledby="perm-standing-title" className="mt-10">
          <h2 id="perm-standing-title" className="font-heading text-2xl font-bold">
            <KeepWhole>How the PERM requests stand</KeepWhole>
          </h2>{" "}
          <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 [&>*]:min-w-0">
            {outcomes.map((o) => (
              <div key={o.label} className="bg-tint p-3 sm:p-4">
                <dt className="text-sm text-soft">{keepWhole(o.label)}</dt>{" "}
                <dd className="m-0 mt-1 font-heading text-2xl font-bold tabular-nums sm:text-3xl">{formatInt(o.n)}</dd>
              </div>
            ))}
          </dl>{" "}
          {open.length ? (
            <>
              <h3 className="mt-6 font-heading text-xl font-bold">Still open, by DOL&apos;s status</h3>{" "}
              <ul className="mt-3 space-y-3">
                {open.map(([status, n]) => (
                  <li key={status}>
                    <p className="flex justify-between gap-3 text-base">
                      <span>{keepWhole(prettyStatus(status))}</span>{" "}
                      <span className="font-mono tabular-nums">{formatInt(n)}</span>
                    </p>{" "}
                    {/* The count is in words above, so the bar is for the eye alone. */}
                    <span aria-hidden="true" className="mt-1 block h-3 border-2 border-border">
                      <span className="block h-full min-w-[2px] bg-data-warn" style={{ width: `${(n / open[0]![1]) * 100}%` }} />
                    </span>{" "}
                  </li>
                ))}
              </ul>
            </>
          ) : null}{" "}
          <p className="mt-3 text-sm text-soft">
            <KeepWhole>PERM wage requests only, by our check of DOL&apos;s case-status service.</KeepWhole>
          </p>
        </section>
      ) : null}{" "}
      <nav aria-label="Other months" className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-2 border-t-2 border-border pt-6">
        {before ? (
          <Link href={`/pwd-cases/${before}`} className="link inline-flex min-h-11 items-center gap-1.5">
            <ArrowLeftIcon aria-hidden="true" className="size-4" weight="bold" /> {formatMonth(before)}
          </Link>
        ) : null}{" "}
        {after ? (
          <Link href={`/pwd-cases/${after}`} className="link inline-flex min-h-11 items-center gap-1.5">
            {formatMonth(after)} <ArrowRightIcon aria-hidden="true" className="size-4" weight="bold" />
          </Link>
        ) : null}{" "}
        <Link href="/pwd-cases" className="link inline-flex min-h-11 items-center sm:ml-auto">
          Where wage requests stand
        </Link>
      </nav>
      <DataProvenance datasets={["pwd-status", "pw-disclosure"]} />
    </div>
  );
}
