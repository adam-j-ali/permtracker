import Link from "next/link";

import { keepWhole } from "@/components/ui/keep-whole";
import { KindsBreakNote } from "@/components/uscis/KindsBreakNote";
import { MonthOutlook } from "@/components/uscis/MonthOutlook";
import { getOpenOdds } from "@/lib/db/uscisDecisions";
import { getSampleMonths } from "@/lib/db/uscisSample";
import { estimateMonthsAhead, outlookView } from "@/lib/monthAhead";
import { oddsHeadline, oddsLine, oddsOf, OPEN_ODDS_PATH } from "@/lib/openOdds";
import { softFail } from "@/lib/softRead";
import { N400_OFFICES_PATH } from "@/lib/uscisOffices";
import { CARD_TITLE } from "@/lib/pageTitle";
import { monthYear } from "@convex/lib/months";

/**
 * Under a receipt that's still waiting: of the cases of its form filed the same month that were waiting too, how many
 * USCIS approved in the last weeks, and how many of everyone filed that month will be decided in the months ahead at that
 * pace. The group's figures, never one case's. Nothing for a failed read or a small month.
 */
export async function OddsLikeYours({ form, month }: { form: string; month: string }) {
  const [doc, sample] = await Promise.all([getOpenOdds().catch(softFail("OddsLikeYours", null)), getSampleMonths().catch(softFail("OddsLikeYours.sample", null))]);
  const mine = oddsOf(doc, form, month);
  if (!doc || !mine) return null;
  const outlook = estimateMonthsAhead(doc, sample, form);
  const ahead = outlook && outlookView(outlook, month);
  return (
    <section className="mt-8 border-2 border-border bg-card p-5 sm:p-6" aria-labelledby="odds-like-yours">
      <h2 id="odds-like-yours" className={CARD_TITLE}>
        {keepWhole(`${form}s filed with yours`)}
      </h2>{" "}
      <p className="mt-3 font-heading text-3xl font-bold">{oddsHeadline(doc, mine)}</p>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed">{keepWhole(oddsLine(doc, form, mine))}</p>{" "}
      {ahead ? <MonthOutlook as="h3" view={ahead} form={form} filed={monthYear(month) ?? month} className="mt-6 max-w-2xl" /> : null}{" "}
      <KindsBreakNote form={form} month={month} className="mt-4 max-w-2xl" />{" "}
      {form === "N-400" ? (
        <p>
          <Link href={N400_OFFICES_PATH} className="link inline-flex min-h-11 items-center font-semibold">
            Pick your field office to see when it reaches you
          </Link>
        </p>
      ) : null}{" "}
      <Link href={`${OPEN_ODDS_PATH}?form=${form}&filed=${month}`} className="link mt-1 inline-flex min-h-11 items-center font-semibold">
        Is USCIS going in order? Compare your month
      </Link>
    </section>
  );
}
