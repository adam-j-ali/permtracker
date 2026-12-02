import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { Tile } from "@/components/numbers/Tile";
import { WaitTrendChart } from "@/components/numbers/WaitTrendChart";
import { PwdDateEstimate } from "@/components/pwd/PwdDateEstimate";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import type { PwdDayData } from "@/lib/pwdDay";
import type { PwdLine } from "@/lib/pwdLine";
import { outcomeMix, speedVerdict, yearOnYear, type PwdQueueDoc, type WaitTrend } from "@/lib/pwdNow";
import type { PwdReviewRow } from "@convex/lib/dolProcessingTimes";
import { longDate, monthYear } from "@convex/lib/months";

/**
 * The wage request board's wait (/pwd-cases#wait): when a request filed on a given day is likely to be decided, how
 * long the requests DOL decided each month waited, how requests end, and the month each of DOL's wage queues is on,
 * with its second looks. Every figure names its source and day; a tile whose data didn't load is left out. The tool
 * with the whole estimate stays its own page (/tools/pwd-calculator), linked from here. Server component.
 */

const pct = (x: number | null) => (x === null ? null : `${(Math.round(x * 1000) / 10).toFixed(1).replace(/\.0$/, "")}%`);

export interface OtherQueue {
  program: string;
  month: string | null;
}

export interface PwdWaitProps {
  line: PwdLine | null;
  dayData: PwdDayData | null;
  queue: PwdQueueDoc | null;
  trend: WaitTrend | null;
  /** DOL's own table: the month and its date. */
  dol: { frontier: string | null; asOf: string | null };
  /** DOL's other wage queues (H-1B, H-2B, CW-1), the month each is on. */
  others: readonly OtherQueue[];
  /** Redeterminations and Center Director reviews, the month DOL is on for each program. */
  reviews?: readonly PwdReviewRow[];
}

/** DOL's wage queues and their second looks: the month each is on, PERM first. */
export function PwdQueuesTile({ dol, others, reviews = [] }: Pick<PwdWaitProps, "dol" | "others" | "reviews">) {
  if (others.length === 0 && !dol.frontier) return null;
  const reviewPrograms = [...new Set(reviews.map((r) => r.program))].sort((a, b) =>
    a === "PERM" ? -1 : b === "PERM" ? 1 : a.localeCompare(b),
  );
  const reviewMonth = (program: string, kind: PwdReviewRow["kind"]) => {
    const r = reviews.find((x) => x.program === program && x.kind === kind);
    return r ? (r.month ? monthYear(r.month) : "None published") : "Not listed";
  };
  return (
    <Tile
      id="pwd-queues"
      className="lg:col-span-5"
      claim="The month each of DOL's wage queues is on"
      sub="DOL's own table, by the visa the wage is for."
      foot={dol.asOf ? `DOL's processing-times page, as of ${dol.asOf}.` : "DOL's processing-times page."}
    >
      <dl className="space-y-2">
        {dol.frontier ? (
          <div className="flex items-baseline justify-between gap-3 text-base">
            <dt>PERM</dt>{" "}
            <dd className="font-semibold">{dol.frontier}</dd>
          </div>
        ) : null}
        {others.map((q) => (
          <div key={q.program} className="flex items-baseline justify-between gap-3 text-base">
            <dt>{keepWhole(q.program)}</dt>{" "}
            <dd className="font-semibold">{q.month ? monthYear(q.month) : "Not published"}</dd>
          </div>
        ))}
      </dl>{" "}
      {reviewPrograms.length > 0 ? (
        <table className="mt-5 w-full text-sm">
          <caption className="pb-2 text-left text-base">
            Requests sent back for a second look: a redetermination, or a Center Director review.{" "}
          </caption>
          <thead>
            <tr className="border-b-2 border-input text-left">
              <th scope="col" className="py-1.5 pr-2 font-semibold">
                Visa{" "}
              </th>
              <th scope="col" className="py-1.5 pr-2 font-semibold">
                Redetermination{" "}
              </th>
              <th scope="col" className="py-1.5 font-semibold">
                Director review{" "}
              </th>
            </tr>
          </thead>
          <tbody>
            {reviewPrograms.map((p) => (
              <tr key={p} className="border-b border-border">
                <th scope="row" className="py-1.5 pr-2 text-left font-normal">
                  {p}{" "}
                </th>
                <td className="py-1.5 pr-2 font-semibold">{reviewMonth(p, "redetermination")}{" "}</td>
                <td className="py-1.5 font-semibold">{reviewMonth(p, "center-director")}{" "}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </Tile>
  );
}

export function PwdWaitSection({ line, dayData, queue, trend, dol, others, reviews = [] }: PwdWaitProps) {
  const mix = queue ? outcomeMix(queue) : null;
  const yoy = trend ? yearOnYear(trend) : null;
  const newest = trend ? [...trend.months].reverse().find((m) => !m.partial) : undefined;
  const mixRows = mix
    ? [
        { label: "Determination issued", n: mix.issued, fill: "bg-chart-green" },
        { label: "Withdrawn by the employer", n: mix.withdrawn, fill: "bg-chart-purple" },
        { label: "Returned or ended another way", n: mix.other, fill: "bg-muted-foreground/40" },
      ]
    : [];

  return (
    <section id="wait" aria-labelledby="wait-h" className="mt-12 scroll-mt-24">
      <h2 id="wait-h" className="font-heading text-3xl font-bold leading-tight sm:text-4xl">
        How long wage requests take
      </h2>{" "}
      <div className="mt-5 grid grid-cols-1 gap-2 lg:grid-cols-12 [&>*]:min-w-0">
        {dayData ? (
          <Tile
            id="pwd-when"
            object
            className="lg:col-span-7"
            claim="When might mine be decided?"
            sub="Put in the day it was filed. No number needed."
          >
            <PwdDateEstimate data={dayData} lineDay={line?.day ?? null} filedByDay={queue?.filedByDay ?? []} />
            <p className="mt-4">
              <Link href="/tools/pwd-calculator" className="link inline-flex min-h-11 items-center gap-1.5 font-semibold">
                The wage request wait calculator
                <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4" />
              </Link>
            </p>
          </Tile>
        ) : null}{" "}

        {trend && newest ? (
          <Tile
            id="pwd-wait"
            className="lg:col-span-5"
            figure={`${formatInt(newest.p50)} days`}
            claim={`How long requests DOL decided in ${monthYear(newest.m)} waited`}
            sub={
              yoy
                ? `${speedVerdict(yoy).short}: the median, filing to determination, was ${formatInt(yoy.then.p50)} days in ${monthYear(yoy.then.m)}.`
                : "The median, filing to determination."
            }
            foot={`DOL's published wage-request files, through ${longDate(trend.filesThrough)}.${
              line ? ` Since then, by our check: requests filed ${longDate(line.day)} are being decided now.` : ""
            }`}
          >
            <WaitTrendChart trend={trend} noun="requests" label="Median days from filing to determination, by the month DOL decided" />
          </Tile>
        ) : null}{" "}

        {mix ? (
          <Tile
            id="pwd-end"
            className="lg:col-span-7"
            figure={pct(mix.issuedShare) ?? formatInt(mix.issued)}
            claim="of the requests that ended got a wage"
            sub={`Every PERM wage request filed since ${longDate(mix.filedSince)}: ${formatInt(mix.closed)} ended, ${formatInt(mix.waiting)} still waiting, ${formatInt(mix.rfi)} waiting on the employer's answer to an RFI.`}
            foot={`Our daily check of DOL's case status, ${longDate(queue!.asOf)}.`}
          >
            <div className="flex h-4 w-full overflow-hidden border-2 border-foreground" aria-hidden="true">
              {mixRows.map((r) =>
                r.n > 0 ? <div key={r.label} className={r.fill} style={{ width: `${(r.n / Math.max(1, mix.closed)) * 100}%` }} /> : null,
              )}
            </div>{" "}
            <dl className="mt-4 space-y-2">
              {mixRows.map((r) => (
                <div key={r.label} className="flex items-baseline justify-between gap-3 text-base">
                  <dt className="flex items-center gap-2">
                    <span className={`inline-block size-3 border border-foreground ${r.fill}`} aria-hidden="true" />{" "}
                    {keepWhole(r.label)}
                  </dt>{" "}
                  <dd className="tabular-nums">
                    {formatInt(r.n)}
                    {mix.closed > 0 ? <span className="text-muted-foreground">, {pct(r.n / mix.closed)}</span> : null}
                  </dd>
                </div>
              ))}
            </dl>
          </Tile>
        ) : null}{" "}

        <PwdQueuesTile dol={dol} others={others} reviews={reviews} />
      </div>
    </section>
  );
}
