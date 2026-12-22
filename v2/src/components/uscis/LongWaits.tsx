import Link from "next/link";

import { keepWhole } from "@/components/ui/keep-whole";
import { formatInt, formatPercent } from "@/lib/format";
import type { LongWaits as LongWaitsFigure } from "@/lib/uscisSample";
import { MONTH_NAMES } from "@convex/lib/months";

const monthWords = (m: string) => `${MONTH_NAMES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;

/** Where the part sits on a form's page: the questions and the lead link to it. */
export const LONG_WAITS_ID = "over-a-year";

const share0 = (w: LongWaitsFigure) => formatPercent(w.share, 0);
/** A sampled month makes the total an estimate, and a count to the last case would say more than it knows. */
const about = (n: number) => formatInt(n >= 10_000 ? Math.round(n / 1000) * 1000 : Math.round(n / 100) * 100);

export const longWaitsQuestion = (form: string) => `How many ${form}s have waited over a year?`;
export const longWaitsAnswer = (form: string, w: LongWaitsFigure) =>
  `About ${about(w.overYear)} online ${form}s filed over a year ago are still open. That's ${share0(w)} of the ones open now.`;

/**
 * "How many people have been waiting over a year, and is there something I can do?" One form's online cases still open,
 * the ones filed over a year ago as the bar's filled part, and the two steps someone that late can take.
 */
export function LongWaits({ form, waits }: { form: string; waits: LongWaitsFigure }) {
  return (
    <section id={LONG_WAITS_ID} aria-labelledby={`${LONG_WAITS_ID}-title`} className="mt-10 max-w-3xl scroll-mt-24" data-source-kind="measured">
      <h3 id={`${LONG_WAITS_ID}-title`} className="font-heading text-xl font-bold">
        {keepWhole(longWaitsQuestion(form))}
      </h3>{" "}
      <p className="mt-3 text-lg leading-relaxed">
        {keepWhole(longWaitsAnswer(form, waits))}
      </p>{" "}
      <div className="mt-4 h-6 w-full border-2 border-foreground bg-background" aria-hidden="true">
        <div className="h-full bg-data-warn" style={{ width: `${waits.share * 100}%` }} />
      </div>{" "}
      <p className="mt-2 text-sm text-soft">
        {keepWhole(`Yellow: filed in ${monthWords(waits.through)} or before. The rest were filed since. Every kind of ${form}, from the receipt numbers we check.`)}
      </p>{" "}
      <p className="mt-5 text-base font-bold">What you can do</p>{" "}
      <ul className="mt-1">
        <li>
          <Link href="/tools/uscis-case-inquiry" className="link inline-flex min-h-11 items-center">
            See the day you can ask USCIS about your case
          </Link>{" "}
        </li>{" "}
        <li>
          <Link href="/guides/uscis-congressional-inquiry" className="link inline-flex min-h-11 items-center">
            Ask your congressperson&apos;s office to help
          </Link>{" "}
        </li>
      </ul>
    </section>
  );
}
