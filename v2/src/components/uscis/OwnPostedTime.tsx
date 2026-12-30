import { IntentLink } from "@/components/ui/intent-link";

import { StageTag } from "@/components/data/ExpectedSign";
import { KeepWhole } from "@/components/ui/keep-whole";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import { easternDay } from "@/lib/time";
import { softFail } from "@/lib/softRead";
import { ownPostedTime } from "@/lib/uscisPosted";
import { FORM_PAGES } from "@/lib/uscisForms";
import { longDate } from "@convex/lib/months";
import { CARD_TITLE } from "@/lib/pageTitle";

/**
 * Under an open receipt's result, for a form USCIS posts one time for (the I-129F, the I-751, the N-400): how long
 * USCIS says the form is taking, and when that lands for this one. Nothing for a decided case, a form posted by
 * category, or a failed read.
 */
export async function OwnPostedTimeCard({ form, grp, month }: { form: string; grp: string; month: string | null }) {
  const doc = await getUscisPosted().catch(softFail("OwnPostedTimeCard", null));
  const time = ownPostedTime(doc, easternDay(), { form, grp, month });
  if (!time) return null;
  const page = FORM_PAGES.find((p) => p.form === form);
  return (
    <section className="mt-8 border-2 border-border bg-card p-5 sm:p-6" aria-labelledby="posted-time-title">
      <h2 id="posted-time-title" className={CARD_TITLE}>
        <KeepWhole>{`How long the ${form} is taking`}</KeepWhole>
      </h2>{" "}
      <p className="mt-3 font-heading text-3xl font-bold tabular-nums">{time.value}</p>{" "}
      {time.late ? <StageTag stage="late" className="mt-2" /> : null}{" "}
      <p className="mt-2 text-base leading-relaxed">
        <KeepWhole>
          {`USCIS's posted time: it decided 8 in 10 cases within that long. Posted ${longDate(time.published) ?? time.published}.${time.yours ? ` ${time.yours}` : ""}`}
        </KeepWhole>
      </p>{" "}
      {page ? (
        <p className="mt-2 text-base">
          <IntentLink href={`/uscis-processing-times/${page.slug}`} className="link inline-flex min-h-11 items-center font-semibold">
            <KeepWhole>{`Times, cases waiting and decisions for the ${form}`}</KeepWhole>
          </IntentLink>
        </p>
      ) : null}
    </section>
  );
}
