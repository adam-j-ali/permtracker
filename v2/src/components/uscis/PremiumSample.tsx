import { FinePrint } from "@/components/data/FinePrint";
import { PageSection } from "@/components/data/PageSection";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { ScrollBox } from "@/components/ui/scroll-box";
import { getSamplePremium } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt, formatShareOf } from "@/lib/format";
import { softFail } from "@/lib/softRead";
import {
  DHS_PREMIUM_REFUNDS,
  clockShare,
  premiumFigures,
  type PremiumClocksDoc,
  type PremiumFormFigures,
} from "@/lib/premiumSample";
import { PREMIUM_FORMS, isPremiumForm, type PremiumForm } from "@convex/lib/perm";

/**
 * "How often USCIS meets the premium clock, in our sample": the premium clocks our sample watched begin, how many
 * USCIS acted on within 5 and 10 business days and by the period's last day (from 30 watched that long, with a 95%
 * range), the refunds standing as a receipt's newest status, and DHS's own count of refunds beside it. On each form
 * page USCIS offers premium on (I-129, I-140, I-539, I-765) and the premium clock tool. The figures are the nightly
 * history load's (scripts/lib_premium_clock.py, perm_docs 'uscis_sample_premium'); nothing here reads a case.
 */

const PERIOD_WORDS: Record<PremiumForm, string> = {
  "I-129": "15 business days",
  "I-140": "15 business days, or 45 for a waiver or a multinational manager",
  "I-539": "30 business days",
  "I-765": "30 business days",
};

const months = (days: number) => {
  const m = Math.round(days / 30.4);
  return m <= 1 ? `${formatInt(days)} days` : `${m} months`;
};

/** A share cell: "84% (78% to 89%)", or "Too few" under the floor. */
function ShareCell({ acted, watched, floor }: { acted: number; watched: number; floor: number }) {
  const s = clockShare(acted, watched, floor);
  if (!s) {
    return <span className="text-muted-foreground">{watched > 0 ? `Too few (${formatInt(watched)})` : "None yet"}</span>;
  }
  return (
    <>
      <b>{s.share}</b>{" "}
      <span className="text-sm text-muted-foreground">{`(${s.low} to ${s.high}, of ${formatInt(watched)})`}</span>
    </>
  );
}

/** The one sentence the section leads with for the page's own form. */
function leadLine(f: PremiumFormFigures | null, doc: PremiumClocksDoc, form: PremiumForm): string | null {
  if (!f) return null;
  const period = f.periods[0];
  const met = period ? clockShare(period.acted, period.watched, doc.floor) : null;
  if (period && met) {
    return `Of the ${formatInt(period.watched)} premium ${form} clocks our sample watched to their last day, USCIS approved, denied or asked for evidence in time on ${met.share} (likely ${met.low} to ${met.high}).`;
  }
  const five = f.checks.find((c) => c.days === 5);
  const ten = f.checks.find((c) => c.days === 10);
  const s5 = five ? clockShare(five.acted, five.watched, doc.floor) : null;
  const s10 = ten ? clockShare(ten.acted, ten.watched, doc.floor) : null;
  // The period beside a share counted short of it, so 2% in 5 days on a 30-day clock reads as early, not as missed.
  const of = `, on a clock of ${PERIOD_WORDS[form]}`;
  if (s5 && s10) {
    return `Of the premium ${form} clocks our sample watched begin, USCIS had approved, denied or asked for evidence on ${s5.share} within 5 business days and ${s10.share} within 10${of}.`;
  }
  if (s5) return `Of the premium ${form} clocks our sample watched begin, USCIS had approved, denied or asked for evidence on ${s5.share} within 5 business days${of}.`;
  return null;
}

export async function PremiumSample({ form, className }: { form: string; className?: string }) {
  if (!isPremiumForm(form)) return null;
  const doc = await getSamplePremium().catch(softFail<PremiumClocksDoc | null>("PremiumSample.getSamplePremium", null));
  if (!doc) return null;
  const own = premiumFigures(doc, form);
  const lead = leadLine(own, doc, form);
  const asOf = formatAsOf(doc.as_of) ?? doc.as_of;
  const from = formatAsOf(doc.window_from) ?? doc.window_from;
  const dhs = DHS_PREMIUM_REFUNDS.forms[form];
  const dhsShare = formatShareOf(dhs.refunds, dhs.requests);
  const rows = PREMIUM_FORMS.map((f) => premiumFigures(doc, f)).filter((f): f is PremiumFormFigures => f !== null);
  const ordered = [...rows.filter((r) => r.form === form), ...rows.filter((r) => r.form !== form)];
  const refunds = own?.refunds_now;

  return (
    <PageSection
      id="premium-sample"
      title="How often USCIS meets the premium clock, in our sample"
      lede={`Premium clocks our sample watched begin from ${from} to ${asOf}, read again at least every two days.`}
      className={className}
    >
      <div className="max-w-3xl">
        {lead ? <p className="text-lg leading-relaxed">{keepWhole(lead)}</p> : null}{" "}
        <p className="mt-3 text-base leading-relaxed">
          <KeepWhole>
            {`DHS's own count: USCIS refunded ${formatInt(dhs.refunds)} premium ${form} fees a year for missing the clock, ${dhsShare} of ${formatInt(dhs.requests)} requests (the average of ${DHS_PREMIUM_REFUNDS.years}, in DHS's proposal of ${formatAsOf(DHS_PREMIUM_REFUNDS.asOf)}).`}
          </KeepWhole>
        </p>{" "}
        {refunds && refunds.n > 0 && refunds.median_days !== null ? (
          <p className="mt-3 text-base leading-relaxed">
            <KeepWhole>
              {`What a refund leads to: ${formatInt(refunds.n)} premium ${form}s in our sample show “Premium Processing Fee Will Be Refunded” as their newest status, the refund dated by USCIS a median of ${months(refunds.median_days)} before ${asOf}${refunds.over_a_year > 0 ? `, ${formatInt(refunds.over_a_year)} of them over a year` : ""}. A refund doesn't come with a decision, and these cases are still waiting.`}
            </KeepWhole>
          </p>
        ) : null}
      </div>{" "}
      <ScrollBox label="Premium clocks in our sample, by form" className="mt-6 border-t-2 border-[var(--object-border)]">
        <table className="w-full min-w-[720px] border-collapse text-left text-base">
          <caption className="sr-only">{`Premium clocks our sample watched begin from ${from} to ${asOf}, by form: how many USCIS acted on within 5 and 10 business days and by the period's last day, and the refunds standing now`}</caption>
          <thead className="dark border-b border-black bg-[#141414] text-foreground">
            <tr>
              <th scope="col" className="px-3 py-3 text-sm font-bold">Form and its clock{" "}</th>
              <th scope="col" className="px-3 py-3 text-right text-sm font-bold">Clocks watched{" "}</th>
              <th scope="col" className="px-3 py-3 text-sm font-bold">Acted on within 5 business days{" "}</th>
              <th scope="col" className="px-3 py-3 text-sm font-bold">Within 10{" "}</th>
              <th scope="col" className="px-3 py-3 text-sm font-bold">By the last day{" "}</th>
              <th scope="col" className="px-3 py-3 text-right text-sm font-bold">Refunds standing now{" "}</th>
            </tr>
          </thead>
          <tbody className="bg-card">
            {ordered.map((f) => {
              const five = f.checks.find((c) => c.days === 5);
              const ten = f.checks.find((c) => c.days === 10);
              const period = f.periods[0];
              return (
                <tr key={f.form} className={`border-t-2 border-border/30 ${f.form === form ? "bg-tint" : ""}`}>
                  <th scope="row" className="px-3 py-3 font-semibold">
                    <KeepWhole>{f.form}</KeepWhole>{" "}
                    <span className="block text-sm font-normal text-muted-foreground">{keepWhole(PERIOD_WORDS[f.form])}</span>{" "}
                  </th>
                  <td className="px-3 py-3 text-right tabular-nums">{formatInt(f.watched)}{" "}</td>
                  <td className="px-3 py-3 tabular-nums">
                    <ShareCell acted={five?.acted ?? 0} watched={five?.watched ?? 0} floor={doc.floor} />{" "}
                  </td>
                  <td className="px-3 py-3 tabular-nums">
                    <ShareCell acted={ten?.acted ?? 0} watched={ten?.watched ?? 0} floor={doc.floor} />{" "}
                  </td>
                  <td className="px-3 py-3 tabular-nums">
                    <ShareCell acted={period?.acted ?? 0} watched={period?.watched ?? 0} floor={doc.floor} />{" "}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">{formatInt(f.refunds_now.n)}{" "}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </ScrollBox>{" "}
      <p className="mt-4 max-w-3xl text-base leading-relaxed">
        <KeepWhole>
          {`DHS proposed on ${formatAsOf(DHS_PREMIUM_REFUNDS.asOf)} to give USCIS 30 business days on EB-1A and EB-1B I-140s, to stop the clock for a biometrics or interview notice too, and to keep the fee in more cases, investigations among them. It's a proposal: every clock on this site follows today's rule.`}
        </KeepWhole>{" "}
        <a href={DHS_PREMIUM_REFUNDS.source} target="_blank" rel="noopener noreferrer" className="link font-bold">
          The proposed rule
        </a>
      </p>{" "}
      <FinePrint summary="How we count the premium clocks" className="mt-3">
        <p>
          <KeepWhole>
            {`Our sample reads a spread of USCIS receipt numbers on USCIS's case status page, every pending case at least once a week since ${from} and at least every two days since November 30, 2026. A clock begins at “Case Was Changed To A Premium Processing Case” or “Request For Premium Processing Services Was Received” (the I-129 and I-140), at “Premium Processing Clock Started for My Case”, and at each restart after an answer. The clock for an I-539 or an I-765 waits for every prerequisite, so only “Clock Started” or a restart begins theirs.`}
          </KeepWhole>
        </p>{" "}
        <p className="mt-2">
          <KeepWhole>
            {`A clock counts only when we first saw it within ${doc.slack} business days of its start, so a case first read weeks into its clock never passes for a quick one, and it counts from the day we first looked. USCIS's own date dates each status when its words give one. “Case Was Changed” gives none, so it's dated by the middle of our two looks either side, when those were at most four days apart. The page may change a day or more after USCIS received the I-907, which can only make USCIS look a little quicker.`}
          </KeepWhole>
        </p>{" "}
        <p className="mt-2">
          <KeepWhole>
            {`Acted on means what the rule counts: an approval, a denial, a request for evidence or a notice of intent to deny. A share shows once ${formatInt(doc.floor)} clocks were watched that long, with its 95% range. USCIS's page never says an I-140's classification, so its clock is read at 15 business days. A refund status doesn't say why: USCIS also refunds the fee when it rejects the I-907 or suspends premium processing, and it may keep the fee without a word when it opens a fraud investigation. Business days leave out weekends and federal holidays.`}
          </KeepWhole>
        </p>{" "}
        <p className="mt-2">
          {`The sample isn't every case. A premium case decided before our first look shows only its decision, so the sample can't count the cases that met the clock unseen, and can't give a refund rate the way DHS's count does. DHS's figures are from its tables 5 and 6, as filed on December 14, 2026.`}
        </p>
      </FinePrint>
    </PageSection>
  );
}
