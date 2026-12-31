import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { ChartTips } from "@/components/data/ChartTips";
import { TrendChip } from "@/components/data/FigureRow";
import { FinePrint } from "@/components/data/FinePrint";
import { SeriesLines } from "@/components/data/SeriesLines";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { formatInt, formatShareOf } from "@/lib/format";
import { SECTION_TITLE } from "@/lib/pageTitle";
import {
  businessDays,
  PREMIUM_SPEED_ID,
  premiumSpeed,
  premiumSpeedHow,
  premiumSpeedLimits,
  premiumSpeedMove,
  premiumSpeedTitle,
  premiumSpeedWeek,
  type PremiumSpeedDoc,
} from "@/lib/premiumSpeed";
import { dayTicks, longDate } from "@convex/lib/months";

/** Fewer weeks than this make no line worth drawing. */
const LINE_WEEKS = 3;

/** How many business days premium I-140s take to be approved: the usual days, a bar for each day, and the newest week. */
export function PremiumSpeed({ doc, className = "" }: { doc: PremiumSpeedDoc | null; className?: string }) {
  const v = premiumSpeed(doc);
  if (!doc || !v) return null;
  const max = Math.max(...v.days.map((d) => d.n));
  const move = premiumSpeedMove(v);
  const label = `Premium I-140s approved on each business day after USCIS received them, ${longDate(v.from)} to ${longDate(v.to)}`;
  return (
    <section id={PREMIUM_SPEED_ID} aria-labelledby="speed-title" className={`object clear-right max-w-3xl scroll-mt-24 p-5 ${className}`}>
      <h2 id="speed-title" className={SECTION_TITLE}>
        <KeepWhole>{premiumSpeedTitle(v)}</KeepWhole>
      </h2>{" "}
      <p className="mt-2 text-base leading-relaxed">
        <KeepWhole>{premiumSpeedHow(v)}</KeepWhole>
      </p>{" "}
      <ChartTips label={label} className="mt-4">
        <div className="flex h-36 items-end gap-[3px] border-b-2 border-border sm:h-40 sm:gap-1">
          {v.days.map((d) => (
            <div key={d.day} data-tip={`Business day ${d.day}\n${formatInt(d.n)} approved, ${formatShareOf(d.n, v.n)}`} className="flex h-full min-w-0 flex-1 items-end">
              {d.n > 0 ? (
                <span className={`block w-full border-2 border-b-0 border-border ${d.usual ? "bg-data-info" : "bg-chart-blue"}`} style={{ height: `${Math.max(2, Math.round((d.n / max) * 1000) / 10)}%` }} />
              ) : null}
            </div>
          ))}
        </div>
        <div aria-hidden="true" className="mt-1 flex gap-[3px] sm:gap-1">
          {v.days.map((d) => (
            <span key={d.day} className={`min-w-0 flex-1 text-center font-mono text-sm tabular-nums tracking-tight ${d.usual ? "font-bold" : "text-muted-foreground"}`}>
              {d.day}{" "}
            </span>
          ))}
        </div>
      </ChartTips>{" "}
      <div aria-hidden="true" className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <span>Business days since USCIS received it</span>{" "}
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 border border-border bg-data-info" /> Most were approved on these days
        </span>
      </div>{" "}
      <p className="mt-4 text-base">
        <KeepWhole>{premiumSpeedWeek(v)}</KeepWhole>
      </p>{" "}
      {move ? <TrendChip className="mt-2" trend={move} /> : null}{" "}
      <FinePrint summary="How we count this" className="mt-3">
        <p>
          <KeepWhole>{`The bars are ${formatInt(v.n)} approvals from ${longDate(v.from)} to ${longDate(v.to)}. The darker ones hold ${formatShareOf(v.days.reduce((a, d) => a + (d.usual ? d.n : 0), 0), v.n)} of them.`}</KeepWhole>
        </p>{" "}
        {premiumSpeedLimits(doc).map((text) => (
          <Fragment key={text}>
            <p>
              <KeepWhole>{text}</KeepWhole>
            </p>{" "}
          </Fragment>
        ))}
        {v.weeks.length >= LINE_WEEKS ? (
          <SeriesLines
            className="mt-3"
            label="Typical business days to a premium I-140's approval, by week"
            unit="Typical business days"
            counts={["business day", "business days"]}
            series={[{ key: "now", label: "Typical", look: "blue" }]}
            points={v.weeks.map((w) => ({ key: w.monday, label: `Week of ${longDate(w.monday)}`, tick: dayTicks(v.weeks.map((x) => x.monday))(w.monday), values: { now: w.median } }))}
          />
        ) : null}
      </FinePrint>{" "}
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">Business day{" "}</th>
              <th scope="col">Approved{" "}</th>
            </tr>
          </thead>
          <tbody>
            {v.days.map((d) => (
              <tr key={d.day}>
                <th scope="row">{d.day}{" "}</th>
                <td>{formatInt(d.n)}{" "}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** The I-140 page's one line: the usual premium days, with the bars behind it. `bothCenters` says why it isn't split. */
export function PremiumSpeedLine({ doc, className, bothCenters = false }: { doc: PremiumSpeedDoc | null; className?: string; bothCenters?: boolean }) {
  const v = premiumSpeed(doc);
  if (!v) return null;
  return (
    <p className={className}>
      {keepWhole(`With premium processing, most I-140s are approved in ${businessDays(v.low, v.high)}.`)}{" "}
      {bothCenters ? keepWhole("That's both centers together, because a receipt number that starts with IOE doesn't say which one has the case. A national interest waiver has 45 business days. ") : null}
      <IntentLink href={`/premium-processing#${PREMIUM_SPEED_ID}`} className="link">
        See every day
      </IntentLink>
    </p>
  );
}
