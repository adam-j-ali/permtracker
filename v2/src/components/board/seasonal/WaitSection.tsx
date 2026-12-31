"use client";

// Drawn by the client from its figures (and still in the server's HTML): a server-drawn panel travelled twice, as
// HTML and as the page's data, and this page has four programs' worth.
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { Tile } from "@/components/numbers/Tile";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatInt, formatShareOf, formatDays } from "@/lib/format";
import type { SeasonalWait } from "@/lib/seasonalBoard";
import { checkedLabel } from "@/lib/time";
import { longDate, monthDay, monthYear } from "@convex/lib/months";
import { BAND_TITLE } from "@/lib/pageTitle";

/**
 * The seasonal and CNMI work board's wait (/seasonal-cases#wait), for the program picked: how long the wage requests
 * and the applications DOL decided each day of the last four weeks had waited, in calendar days from filing (our
 * check; a day with fewer than 50 says nothing and is left out, so CW-1 rarely has one), the month DOL's own table
 * names for each wage queue, and how long DOL's published files say these take (src/lib/seasonalTiming.ts: an H-2A
 * application is decided against the first day of work, H-2B and CW-1 from filing). Server component.
 */

const DAYS_SHOWN = 28;

/** One visa's typical wait in DOL's published files (perm_docs['seasonal_timing']). */
export interface TimingRow {
  visa: string;
  /** "filed": days from filing to decision; "start": days before the first day of work. */
  basis: "filed" | "start";
  n: number;
  p25: number;
  p50: number;
  p75: number;
  from: string | null;
  to: string | null;
  /** H-2A: the share decided at least `deadlineDays` before the first day of work. */
  onTime?: { share: number; deadlineDays: number };
}

export interface SeasonalWaitProps {
  /** Each day's wage requests and applications, by how long they waited (seasonalWaits). */
  wage: readonly SeasonalWait[];
  certified: readonly SeasonalWait[];
  /** The wage queues' months in DOL's own table, how long those requests waited by its date, and that date. */
  dol: { queues: readonly { visa: string; month: string | null; wait: string | null }[]; asOf: string | null };
  timing: readonly TimingRow[];
  /** When our check last read DOL, epoch ms. */
  asOf: number | null;
  /** Said in place of the check's waits when the program's own record runs short (H-2A, src/lib/seasonalBoard.ts). */
  withheld?: string | null;
}

function WaitTile({ id, list, what, foot, className }: { id: string; list: readonly SeasonalWait[]; what: string; foot: string; className: string }) {
  const shown = list.slice(-DAYS_SHOWN);
  const newest = shown.at(-1);
  if (!newest) return null;
  const cols: Column[] = shown.map((w) => ({
    key: w.date,
    value: w.days,
    label: longDate(w.date) ?? w.date,
    tip: `Decided ${monthDay(w.date) ?? w.date}\n${formatInt(w.n)} ${what}\nThe middle one filed ${monthDay(w.middle) ?? w.middle}, ${formatDays(w.days)} before`,
    now: w === newest,
  }));
  return (
    <Tile
      id={id}
      className={className}
      figure={formatDays(newest.days)}
      claim={keepWhole(`How long the ${what} DOL decided ${monthDay(newest.date) ?? newest.date} waited`)}
      sub={`The middle one of the ${formatInt(newest.n)} was filed ${longDate(newest.middle)}${
        newest.from !== newest.to ? `, and most were filed ${monthDay(newest.from)} to ${monthDay(newest.to)}` : ""
      }.`}
      foot={foot}
    >
      {cols.length > 1 ? (
        <ColumnChart
          columns={cols}
          label={`Days from filing to decision, for the ${what} DOL decided each day`}
          first={monthDay(shown[0]!.date) ?? ""}
          last={monthDay(newest.date) ?? ""}
          unit="days"
        />
      ) : null}
    </Tile>
  );
}

export function SeasonalWaitSection({ wage, certified, dol, timing, asOf, withheld = null }: SeasonalWaitProps) {
  const foot = `Calendar days from filing to DOL's decision. Our check of DOL's case status${asOf !== null ? `, read ${checkedLabel(asOf)}` : ""}.`;
  const queues = dol.queues.filter((q) => q.month);
  return (
    <section id="wait" aria-labelledby="wait-h" className="mt-12 scroll-mt-24">
      <h2 id="wait-h" className={BAND_TITLE}>
        How long these take
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
        {keepWhole(
          "A wage request is worked in filing order, so its wait is the time since filing. An H-2A application is decided against the first day of work, 30 days before it by the rule (20 CFR 655.160), and H-2B and CW-1 applications from filing.",
        )}
      </p>{" "}
      <div className="mt-5 grid grid-cols-1 gap-2 lg:grid-cols-12 [&>*]:min-w-0">
        <WaitTile id="seasonal-wage-wait" className="lg:col-span-7" list={wage} what="wage requests" foot={foot} />{" "}
        {queues.length ? (
          <Tile
            id="seasonal-dol-queues"
            className="lg:col-span-5"
            claim="The month DOL's own table names for each wage queue"
            sub="The filing month it's deciding, by the visa the wage is for, and how long those requests waited."
            foot={dol.asOf ? `DOL's processing-times page, as of ${dol.asOf}.` : "DOL's processing-times page."}
          >
            <dl className="space-y-2">
              {queues.map((q) => (
                <div key={q.visa} className="flex items-baseline justify-between gap-3 text-base">
                  <dt>{keepWhole(`${q.visa} wage requests`)}</dt>{" "}
                  <dd className="text-right">
                    <b className="font-semibold">{monthYear(q.month)}</b>
                    {q.wait ? <span className="block text-sm">{` ${q.wait} after filing`}</span> : null}
                  </dd>
                </div>
              ))}
            </dl>
          </Tile>
        ) : null}{" "}
        <WaitTile id="seasonal-app-wait" className="lg:col-span-7" list={certified} what="applications certified" foot={foot} />{" "}
        {timing.length ? (
          <Tile
            id="seasonal-files-wait"
            className="lg:col-span-5"
            claim="How long these take in DOL's published files"
            sub="Applications DOL certified, the typical one and the range half fall in."
            foot={`DOL's H-2A, H-2B and CW-1 files${timing[0]?.from && timing[0]?.to ? `, decided ${longDate(timing[0].from)} to ${longDate(timing[0].to)}` : ""}.`}
          >
            <dl className="space-y-3">
              {timing.map((t) => (
                <div key={t.visa} className="text-base">
                  <dt className="font-semibold">{keepWhole(`${t.visa}, ${formatInt(t.n)} certified`)}</dt>{" "}
                  <dd>
                    {t.basis === "start"
                      ? `Decided ${formatDays(t.p50)} before the first day of work, most ${t.p25} to ${t.p75}.${
                          t.onTime ? ` ${formatShareOf(t.onTime.share, 1)} were decided at least ${t.onTime.deadlineDays} days ahead.` : ""
                        }`
                      : `Decided ${formatDays(t.p50)} after filing, most ${t.p25} to ${t.p75}.`}
                  </dd>
                </div>
              ))}
            </dl>
          </Tile>
        ) : null}
      </div>{" "}
      {withheld ? (
        <p className="mt-4 max-w-3xl text-base">{keepWhole(withheld)}</p>
      ) : !wage.length && !certified.length ? (
        <p className="mt-4 text-base">Our check hasn&apos;t seen 50 decided on one day lately, too few to say how long the newest ones waited.</p>
      ) : null}
    </section>
  );
}
