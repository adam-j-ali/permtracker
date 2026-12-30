import { IntentLink } from "@/components/ui/intent-link";
import type { ReactNode } from "react";

import { Gauge } from "@/components/data/Gauge";
import { RingFigure } from "@/components/data/RingChart";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatPercent } from "@/lib/format";
import { longWaitsAnswer, longWaitsQuestion, longWaitsShare } from "@/lib/longWaits";
import type { LongWaits as LongWaitsFigure } from "@/lib/uscisSample";
import { MONTH_NAMES } from "@convex/lib/months";

const monthWords = (m: string) => `${MONTH_NAMES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;

export { longWaitsAnswer, longWaitsQuestion };

/** Where the part sits on a form's page: the questions and the lead link to it. */
export const LONG_WAITS_ID = "over-a-year";

/**
 * "How many people have been waiting over a year, and is there something I can do?" One form's IOE numbers still open,
 * the ones filed over a year ago as the gauge's filled part, and the two steps someone that late can take.
 */
export function LongWaits({
  form,
  waits,
  months = 12,
  picker,
}: {
  form: string;
  waits: LongWaitsFigure;
  /** The span `waits` was counted over. */
  months?: number;
  /** The control that changes the span (LongWaitsBySpan). */
  picker?: ReactNode;
}) {
  return (
    <section id={LONG_WAITS_ID} aria-labelledby={`${LONG_WAITS_ID}-title`} className="mt-10 max-w-3xl scroll-mt-24" data-source-kind="measured">
      <h3 id={`${LONG_WAITS_ID}-title`} className="font-heading text-xl font-bold">
        {keepWhole(longWaitsQuestion(form, months))}
      </h3>{" "}
      {picker}{" "}
      <div className="mt-4 grid grid-cols-1 items-center gap-x-7 gap-y-4 sm:grid-cols-[12rem_minmax(0,1fr)] [&>*]:min-w-0">
        <Gauge
          className="mx-auto"
          share={waits.share}
          color="var(--chart-yellow)"
          rest="var(--card)"
          label={`${longWaitsShare(waits)} of the ${form}s still open were filed in ${monthWords(waits.through)} or before`}
          tip={`${longWaitsShare(waits)} filed in ${monthWords(waits.through)} or before\n${formatPercent(1 - waits.share, 0)} filed since`}
        >
          <RingFigure figure={longWaitsShare(waits)} words="of open cases" />
        </Gauge>{" "}
        <div>
          <p className="text-lg leading-relaxed">{keepWhole(longWaitsAnswer(form, waits, months))}</p>{" "}
          <p className="mt-2 text-sm text-soft">
            {keepWhole(`Yellow: filed in ${monthWords(waits.through)} or before. The rest were filed since. Every kind of ${form}, from the receipt numbers we check.`)}
          </p>
        </div>
      </div>{" "}
      <p className="mt-5 text-base font-bold">What you can do</p>{" "}
      <ul className="mt-1">
        <li>
          <IntentLink href="/tools/uscis-case-inquiry" className="link inline-flex min-h-11 items-center">
            See the day you can ask USCIS about your case
          </IntentLink>{" "}
        </li>{" "}
        <li>
          <IntentLink href="/guides/uscis-congressional-inquiry" className="link inline-flex min-h-11 items-center">
            Ask your congressperson&apos;s office to help
          </IntentLink>{" "}
        </li>
      </ul>
    </section>
  );
}
