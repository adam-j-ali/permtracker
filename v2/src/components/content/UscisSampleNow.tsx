import { IntentLink } from "@/components/ui/intent-link";

import { keepWhole } from "@/components/ui/keep-whole";
import { KindsBreakNote } from "@/components/uscis/KindsBreakNote";
import { getSampleMonths } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { softFail } from "@/lib/softRead";
import { FORM_PAGES } from "@/lib/uscisForms";
import { mixNote } from "@/lib/uscisMonthShare";
import { monthProgress, monthReached, progressShare, type SampleMonthsDoc } from "@/lib/uscisSample";
import { MONTH_NAMES } from "@convex/lib/months";
import { IOE_NUMBERS, withIoeNumbers } from "@convex/lib/receiptWords";

const monthWords = (m: string) => `${MONTH_NAMES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;

/**
 * Where USCIS has got to with one form, from our own sample, for an article: the same figure the form's processing
 * times page leads its sample section with (monthReached), dated, with that page a tap away for every month.
 *
 *   <UscisSampleNow form="I-485" />
 */
export async function UscisSampleNow({ form }: { form: string }) {
  const page = FORM_PAGES.find((p) => p.form === form);
  if (!page) return null;
  const doc = await getSampleMonths().catch(softFail<SampleMonthsDoc | null>("UscisSampleNow.sample", null));
  const rows = doc ? monthProgress(doc, form) : [];
  const href = `/uscis-processing-times/${page.slug}#sample`;
  if (!doc || rows.length === 0) {
    return (
      <p className="my-6 text-base text-muted-foreground">
        {keepWhole(`Our sample's ${form} figures can't be read right now. They're on the `)}
        <IntentLink href={`/uscis-processing-times/${page.slug}`} className="link font-bold">
          {keepWhole(`${form} processing times`)}
        </IntentLink>{" "}
        page.
      </p>
    );
  }
  const reached = monthReached(rows);
  const mix = mixNote(page);
  return (
    <figure className="not-prose prose-reset my-8 border-2 border-border bg-tint p-4 sm:p-6" data-source-kind="measured">
      <p className="text-lg font-semibold leading-relaxed">
        {keepWhole(
          reached
            ? `USCIS has decided at least half the ${withIoeNumbers(`${form}s`)} filed through ${monthWords(reached.reached.month)}: ${progressShare(reached.reached.decided, reached.reached.counted)} of that month's ${formatInt(reached.reached.counted)} checked cases.`
            : `No month has half its ${withIoeNumbers(`${form}s`)} decided yet, among months with 30 or more cases in our sample.`,
        )}
      </p>{" "}
      <KindsBreakNote form={form} className="mt-3" />{" "}
      <figcaption className="mt-3 text-sm leading-relaxed text-muted-foreground">
        {keepWhole(
          `From our large sample of USCIS receipts, as of ${formatAsOf(doc.as_of) ?? doc.as_of}. ${IOE_NUMBERS} only.${mix ? ` ${mix}` : ""}`,
        )}{" "}
        <IntentLink href={href} className="link">
          {keepWhole(`Every filing month for the ${form}`)}
        </IntentLink>
        .
      </figcaption>
    </figure>
  );
}
