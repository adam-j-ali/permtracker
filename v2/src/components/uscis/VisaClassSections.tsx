/**
 * The sections of a visa class page after USCIS's posted times (src/components/uscis/VisaClassPage.tsx): the other class
 * drawn on one chart, the visas State issued with where and how long the interview waits there, USCIS's evidence
 * requests for the petition, the reader's own receipt, and the form's fee and facts.
 */

import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { PageSection } from "@/components/data/PageSection";
import { SeriesLines } from "@/components/data/SeriesLines";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { UscisReceiptForm } from "@/components/tools/UscisReceiptForm";
import { FormFacts } from "@/components/uscis/FormFacts";
import { keepWhole } from "@/components/ui/keep-whole";
import { postName, postSlug } from "@convex/lib/consularReport";
import { monthTick, monthYear, shortDate } from "@convex/lib/months";
import { formatShareOf, andWords } from "@convex/lib/format";
import { monthsTo, nivClass, rankPosts } from "@/lib/consular/niv";
import { classesByPost, classMonths, nivSummary } from "@/lib/db/nivIssuances";
import { getFormEditions } from "@/lib/db/formEditions";
import { getRfeMonths } from "@/lib/db/uscisRfe";
import { getPostedReadings } from "@/lib/db/uscisPosted";
import { getVisaWaits } from "@/lib/db/visaWaits";
import { formatInt } from "@/lib/format";
import { officeTimes, type OfficeTimes } from "@/lib/postedOffices";
import { softFail } from "@/lib/softRead";
import { easternDay } from "@/lib/time";
import { monthLabel as rfeMonthLabel, visaLabel, yearsFor, type RfeMonth } from "@/lib/uscisRfe";
import type { VisaClassPageDef } from "@/lib/visaClasses";
import { nextInterviewsAt, waitWords } from "@/lib/visaWaits";

/** How many months of visas the chart draws, and how many consulates the list names. */
const MONTHS = 24;
const POSTS = 8;

const CLASS_FILLS = ["bg-chart-blue", "bg-chart-orange", "bg-chart-green", "bg-chart-purple"] as const;

/** Each posting's slowest office, so two rows that moved between service centers compare posting by posting. */
function slowestByPosting(times: OfficeTimes): Map<string, number> {
  const out = new Map<string, number>();
  for (const line of [...times.now, ...times.ended]) {
    for (const [day, months] of line.points) out.set(day, Math.max(months, out.get(day) ?? 0));
  }
  return out;
}

export async function CompareRows({ def, first }: { def: VisaClassPageDef; first: OfficeTimes | null }) {
  const other = def.compare;
  if (!other || !first) return null;
  const got = await getPostedReadings(other.posted.form, other.posted.subtype);
  const second = officeTimes(got.readings, got.newest);
  if (!second) return null;
  const mine = slowestByPosting(first);
  const theirs = slowestByPosting(second);
  const name = def.rows[0].leadPlural;
  const points = [...new Set([...mine.keys(), ...theirs.keys()])].sort().map((day) => ({
    key: day,
    label: shortDate(day) ?? day,
    tick: monthTick(day.slice(0, 7)) ?? day,
    values: { mine: mine.get(day) ?? null, theirs: theirs.get(day) ?? null },
  }));
  return (
    <PageSection
      id="compare"
      title={`${def.rows[0].leadPlural} beside ${other.label} petitions`}
      lede="USCIS's posted months at each posting, the slower service center where two posted."
    >
      <SeriesLines
        points={points}
        series={[
          { key: "mine", label: name, look: "blue" },
          { key: "theirs", label: other.label, look: "purple" },
        ]}
        label={`USCIS's posted months for ${name} and ${other.label}, posting by posting`}
        unit="Months posted"
        counts={["month posted", "months posted"]}
      />
    </PageSection>
  );
}

export async function VisasIssued({ def }: { def: VisaClassPageDef }) {
  const visas = def.visas;
  if (!visas) return null;
  const summary = await nivSummary();
  if (!summary?.newest) return null;
  const newest = summary.newest;
  const months = monthsTo(newest, MONTHS);
  const [counts, byPost, waits] = await Promise.all([
    classMonths(visas.classes, months[0]!),
    classesByPost(newest, visas.classes.slice(0, 1)),
    // The interview wait beside each consulate is extra: the list stands without it.
    visas.wait ? getVisaWaits().catch(softFail("visa-class.waits", null)) : null,
  ]);
  if (counts.length === 0) return null;
  const held = new Set(summary.months);
  const n = new Map(counts.map((c) => [`${c.month}|${c.visa_class}`, c.n]));
  const names = visas.classes.map((c) => nivClass(c).name);
  const columns: Column[] = months.map((month) => {
    const parts = visas.classes.map((c, i) => ({ value: n.get(`${month}|${c}`) ?? 0, fill: CLASS_FILLS[i % CLASS_FILLS.length]!, label: names[i] }));
    const total = parts.reduce((a, p) => a + p.value, 0);
    const when = monthYear(month) ?? month;
    return held.has(month)
      ? { key: month, label: when, value: total, parts, tip: `${when}\n${parts.map((p) => `${p.label}: ${formatInt(p.value)}`).join("\n")}` }
      : { key: month, label: when, value: 0, gap: true, tip: `${when}\nNo table from State` };
  });
  const latest = visas.classes.reduce((a, c) => a + (n.get(`${newest}|${c}`) ?? 0), 0);
  const top = rankPosts(byPost, visas.classes[0]!).slice(0, POSTS);
  const rows: BarRow[] = top.map((r) => {
    const slug = postSlug(postName(r.postKey, r.post, null));
    const wait = waits ? nextInterviewsAt(waits.newest, slug).find((w) => w.id === visas.wait) : undefined;
    return {
      key: r.postKey,
      label: (
        <IntentLink href={`/consular-posts/${slug}`} className="link">
          {r.post}
        </IntentLink>
      ),
      sub: wait ? `Next ${wait.label} interview: ${waitWords(wait.cell)}` : undefined,
      value: r.n,
      text: formatInt(r.n),
      tone: "blue",
    };
  });
  const what = andWords(names);
  return (
    <PageSection
      id="visas"
      title="What comes next: the visas the consulates issue"
      lede={`${formatInt(latest)} ${what} visas worldwide in ${monthYear(newest) ?? newest}, from State's monthly tables.`}
    >
      <ColumnChart
        columns={columns}
        label={`${what} visas issued worldwide each month, ${monthYear(months[0]!)} to ${monthYear(newest)}`}
        first={monthYear(months[0]!) ?? months[0]!}
        last={monthYear(newest) ?? newest}
        unit="visas"
        gapKey="No table from State"
      />{" "}
      {names.length > 1 ? (
        <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Colour key">
          {names.map((name, i) => (
            <Fragment key={name}>
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className={`inline-block size-3 ${CLASS_FILLS[i % CLASS_FILLS.length]}`} />
                {keepWhole(name)}
              </li>{" "}
            </Fragment>
          ))}
        </ul>
      ) : null}{" "}
      {rows.length > 0 ? (
        <>
          <h3 className="mt-8 mb-3 font-heading text-xl font-bold">
            {keepWhole(`The consulates that issued the most ${names[0]} visas, ${monthYear(newest) ?? newest}`)}
          </h3>{" "}
          <BarRows inline rows={rows} label={`${names[0]} visas by consulate, ${monthYear(newest)}`} />
        </>
      ) : null}
    </PageSection>
  );
}

/** One evidence file row: its share with a request by fiscal year, and the newest full year's approvals. */
function RfeKey({ rows, visa }: { rows: readonly RfeMonth[]; visa: string }) {
  const years = yearsFor(rows, visa).filter((y) => y.completions > 0);
  if (years.length === 0) return null;
  const full = [...years].reverse().find((y) => y.complete);
  const columns: Column[] = years.map((y) => ({
    key: String(y.fy),
    label: `FY${y.fy}`,
    value: Math.round(y.rfeShare! * 1000) / 10,
    top: formatShareOf(y.rfeCompletions, y.completions),
    partial: !y.complete,
    tip: `FY${y.fy}${y.complete ? "" : " so far"}\n${formatShareOf(y.rfeCompletions, y.completions)} of ${formatInt(y.completions)} decided had a request`,
  }));
  return (
    <li className="object min-w-0 p-4 sm:p-5">
      <p className="font-heading text-lg font-bold">{keepWhole(visaLabel(visa))}</p>{" "}
      {full ? (
        <p className="mt-1 text-base leading-relaxed">
          {keepWhole(`In FY${full.fy}, USCIS approved ${formatShareOf(full.approved, full.completions)} of the ${formatInt(full.completions)} it decided, and ${formatShareOf(full.rfeApproved, full.rfeCompletions)} of those it had asked for more evidence.`)}
        </p>
      ) : null}{" "}
      <ColumnChart
        columns={columns}
        label={`${visaLabel(visa)} petitions decided with a request for evidence, by fiscal year`}
        first={`FY${years[0]!.fy}`}
        last={`FY${years[years.length - 1]!.fy}`}
        unit="percent asked"
        format={(v) => `${Math.round(v)}%`}
        fitTops
        className="mt-3"
      />
    </li>
  );
}

export async function EvidenceRequests({ def }: { def: VisaClassPageDef }) {
  if (!def.rfe) return null;
  const rows = await getRfeMonths();
  const shown = def.rfe.filter((v) => yearsFor(rows, v).some((y) => y.completions > 0));
  if (shown.length === 0) return null;
  const newest = rows.reduce((a, r) => (r.fy > a.fy || (r.fy === a.fy && ((r.month + 2) % 12) > ((a.month + 2) % 12)) ? r : a));
  return (
    <PageSection
      id="evidence"
      title="Requests for evidence and approvals"
      lede={`USCIS's own counts of I-129 petitions by class, through ${rfeMonthLabel(newest.fy, newest.month)}. Columns are the share decided after a request for evidence.`}
    >
      <ul className={shown.length > 1 ? "grid grid-cols-1 gap-6 lg:grid-cols-2" : "grid grid-cols-1 gap-6"}>
        {shown.map((v) => (
          <Fragment key={v}>
            <RfeKey rows={rows} visa={v} />{" "}
          </Fragment>
        ))}
      </ul>{" "}
      <p className="mt-4">
        <Link href="/uscis-rfe-rates" className="link inline-flex min-h-11 items-center">
          Every class, month by month
        </Link>
      </p>
    </PageSection>
  );
}

export async function YourReceiptSection({ def }: { def: VisaClassPageDef }) {
  const form = def.rows[0].posted.form;
  const editions = await getFormEditions().catch(softFail("visa-class.editions", null));
  return (
    <>
      <PageSection id="receipt" title="Your own receipt" lede="Type your receipt number to see what USCIS shows for it, and get an email when it changes.">
        <UscisReceiptForm compact />
      </PageSection>{" "}
      <FormFacts form={form} editions={editions} today={easternDay()} fee={def.fee} />
    </>
  );
}
