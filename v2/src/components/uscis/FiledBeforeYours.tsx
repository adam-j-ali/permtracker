import { IntentLink } from "@/components/ui/intent-link";

import { ChartTips } from "@/components/data/ChartTips";
import { KeepWhole } from "@/components/ui/keep-whole";
import { KindsBreakNote } from "@/components/uscis/KindsBreakNote";
import { getSampleMonths } from "@/lib/db/uscisSample";
import { getUscisMonthly } from "@/lib/db/uscisMonthly";
import { filedBefore, FILED_BEFORE_FORMS, roughCount } from "@/lib/filedBefore";
import { softFail } from "@/lib/softRead";
import { monthYear } from "@convex/lib/months";
import { FoldCaret } from "@/components/data/Fold";
import { CARD_TITLE } from "@/lib/pageTitle";

/**
 * Under an open receipt's result: about how many of its form's cases were filed in an earlier month and are still open,
 * drawn with the reader's own month and the later ones (src/lib/filedBefore.ts has the rule and its check). A count,
 * never a place in line. Nothing when a read fails, the month isn't known or the method misses USCIS's own count.
 */
export async function FiledBeforeYours({ form, month }: { form: string; month: string }) {
  if (!FILED_BEFORE_FORMS.includes(form)) return null;
  const [monthly, sample] = await Promise.all([
    getUscisMonthly().catch(softFail("FiledBeforeYours.monthly", null)),
    getSampleMonths().catch(softFail("FiledBeforeYours.sample", null)),
  ]);
  const r = monthly && sample ? filedBefore(monthly, sample, form, month) : null;
  if (!r) return null;
  const yours = monthYear(month);
  const parts =
    r.same === null || r.after === null
      ? null
      : [
          { key: "before", label: `Filed before ${yours}`, n: r.before, fill: "bg-chart-waiting" },
          { key: "same", label: `Filed in ${yours}, your month`, n: r.same, fill: "bg-primary" },
          { key: "after", label: `Filed after ${yours}`, n: r.after, fill: "bg-chart-sage" },
        ];
  return (
    <section className="mt-8 border-2 border-border bg-card p-5 sm:p-6" aria-labelledby="filed-before-title">
      <h2 id="filed-before-title" className={CARD_TITLE}>
        <KeepWhole>{`${form}s filed before yours and still open`}</KeepWhole>
      </h2>{" "}
      <p className="mt-3 font-heading text-3xl font-bold tabular-nums">
        {r.fewerThan ? `Fewer than ${roughCount(r.before, true)}` : `About ${roughCount(r.before)}`}
      </p>{" "}
      {parts ? (
        <>
          <ChartTips label={`${form}s still open, by when they were filed against yours`} className="mt-4">
            <div aria-hidden="true" className="flex h-9 w-full border-2 border-foreground bg-card">
              {parts.map((p) => (
                <span
                  key={p.key}
                  data-tip={`${p.label}\nAbout ${roughCount(p.n)} still open`}
                  className={`h-full border-r border-foreground last:border-r-0 ${p.fill}`}
                  style={{ width: `${(100 * p.n) / r.pending}%`, minWidth: p.n > 0 ? 3 : 0 }}
                />
              ))}
            </div>
          </ChartTips>{" "}
          <ul className="mt-3 space-y-1 text-base">
            {parts.map((p) => (
              <li key={p.key}>
                <span aria-hidden="true" className={`mr-2 inline-block size-3 border border-foreground align-middle ${p.fill}`} />
                {`${p.label}: about ${roughCount(p.n)}`}
              </li>
            ))}
          </ul>
        </>
      ) : null}{" "}
      <p className="mt-3 text-base leading-relaxed">
        <KeepWhole>
          {`USCIS doesn't decide in filing order, so this isn't your place in line. It counts every kind of ${form}, as of the end of ${monthYear(r.asOf)}.`}
        </KeepWhole>
      </p>{" "}
      <KindsBreakNote form={form} className="mt-3" />{" "}
      <details className="group/fold mt-2">
        <summary className="flex min-h-11 cursor-pointer items-center text-base font-semibold gap-1.5">How it&apos;s worked out{" "}<FoldCaret /></summary>{" "}
        <p className="text-base leading-relaxed">
          <KeepWhole>
            {`USCIS reports how many ${form}s are pending each month and how many it received. We take off the later ones still open, using the share of the receipts we check that are still open in each filing month. To check it, we work out how many have been open over six months the same way: about ${roughCount(r.check.ours)}, where USCIS's own count is ${roughCount(r.check.uscis)}.${r.fewerThan ? " Past a year back it's only a ceiling." : ""}`}
          </KeepWhole>
        </p>{" "}
        <IntentLink href={`/uscis-processing-times/${form.toLowerCase()}`} className="link inline-flex min-h-11 items-center font-semibold">
          <KeepWhole>{`Every filing month for the ${form}`}</KeepWhole>
        </IntentLink>
      </details>
    </section>
  );
}
