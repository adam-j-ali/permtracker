import { CalendarXIcon, HourglassMediumIcon, SealCheckIcon } from "@phosphor-icons/react/ssr";

import { FinePrint } from "@/components/data/FinePrint";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { PageSection } from "@/components/data/PageSection";
import { FoldedFigures } from "@/components/ui/phone-table";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { ScrollBox } from "@/components/ui/scroll-box";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt, formatShareOf } from "@/lib/format";
import {
  DHS_PREMIUM_REFUNDS,
  clockShare,
  decidedRange,
  metSplitWords,
  missedAfterWords,
  premiumFigures,
  premiumLead,
  type PremiumClocksDoc,
  type PremiumFormFigures,
  type PremiumLead,
} from "@/lib/premiumSample";
import { PREMIUM_FORMS, type PremiumForm } from "@convex/lib/perm";

/**
 * A premium form's section, drawn from the nightly figures (PremiumSample reads them; a story passes its own). It
 * leads with three figures, in this order: how long a premium case usually takes to be decided; how often USCIS met
 * the clock, an approval apart from a request for evidence; and how often it missed, with the refunds and how late
 * those since decided were. A figure the sample can't support yet is left out, and where it can't say how often USCIS
 * missed, DHS's own count of the fees refunded for missing the clock stands in that place. Then the sentence on the
 * days 5 and 10 (while the period itself has too few), DHS's count, the refunds standing now, the table by form, the
 * proposed rule and how it's all counted.
 */

const PERIOD_WORDS: Record<PremiumForm, string> = {
  "I-129": "15 business days",
  "I-140": "15 business days, or 45 for a waiver or a multinational manager",
  "I-539": "30 business days",
  "I-765": "30 business days",
};

// USCIS offers premium on the I-765 only in categories (c)(3)(A), (B) and (C), F-1 students' OPT and STEM OPT.
const WHO_CAN_BUY: Partial<Record<PremiumForm, string>> = { "I-765": "OPT and STEM OPT students only, the I-765s that can buy it" };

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

/** The days 5 and 10, for a form whose period has too few clocks watched through it to show. */
function checksLine(f: PremiumFormFigures | null, doc: PremiumClocksDoc, form: PremiumForm): string | null {
  if (!f) return null;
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

/** The three lead figures, each only where the sample supports it; DHS's refunds stand in for the third otherwise. */
function LeadFigures({ lead, form }: { lead: PremiumLead | null; form: PremiumForm }) {
  const dhs = DHS_PREMIUM_REFUNDS.forms[form];
  const icon = (I: typeof SealCheckIcon) => <I weight="bold" className="text-primary-text" />;
  return (
    <FigureRow className="max-w-4xl">
      {lead?.decidedIn ? (
        <Figure
          kind="measured"
          icon={icon(HourglassMediumIcon)}
          label="Usually decided in"
          value={`${formatInt(lead.decidedIn.days)} business ${lead.decidedIn.days === 1 ? "day" : "days"}`}
          note={`Half of the ${formatInt(lead.decidedIn.cases)} premium ${form}s our sample watched from the clock's start were approved or denied by then${
            decidedRange(lead.decidedIn) ? ` (${decidedRange(lead.decidedIn)})` : ""
          }, a request for evidence and its answer counted in.`}
        />
      ) : null}{" "}
      {lead?.met ? (
        <Figure
          kind="measured"
          icon={icon(SealCheckIcon)}
          label={`Met the ${lead.period}-business-day clock`}
          value={lead.met.share}
          note={`${formatInt(lead.met.acted)} of ${formatInt(lead.met.watched)} clocks watched to the last day${
            lead.met.split ? `: ${metSplitWords(lead.met.split)}` : ""
          }.`}
        />
      ) : null}{" "}
      {lead?.missed ? (
        <Figure
          kind="measured"
          icon={icon(CalendarXIcon)}
          label="Missed the clock"
          value={lead.missed.n > 0 ? lead.missed.share : "None"}
          note={`${formatInt(lead.missed.n)} of ${formatInt(lead.missed.watched)}${
            lead.missed.after && lead.missed.n > 0 ? `: ${missedAfterWords(lead.missed.after)}` : ""
          }.`}
        />
      ) : (
        <Figure
          kind="official"
          icon={icon(CalendarXIcon)}
          label="Refunded for missing the clock"
          value={formatShareOf(dhs.refunds, dhs.requests)}
          note={`${formatInt(dhs.refunds)} premium ${form} fees a year of ${formatInt(dhs.requests)} requests, DHS's own count (${DHS_PREMIUM_REFUNDS.years}, in its proposal of ${formatAsOf(DHS_PREMIUM_REFUNDS.asOf)}).`}
        />
      )}
    </FigureRow>
  );
}

export function PremiumSampleView({ doc, form, className }: { doc: PremiumClocksDoc; form: PremiumForm; className?: string }) {
  const own = premiumFigures(doc, form);
  const lead = premiumLead(own, doc.floor);
  // The days 5 and 10 lead only while the period itself has too few clocks to show how often USCIS met it.
  const checks = lead?.met ? null : checksLine(own, doc, form);
  const asOf = formatAsOf(doc.as_of) ?? doc.as_of;
  const from = formatAsOf(doc.window_from) ?? doc.window_from;
  const dhs = DHS_PREMIUM_REFUNDS.forms[form];
  const dhsShare = formatShareOf(dhs.refunds, dhs.requests);
  // A form with no clock watched is no row; where that's the page's own form, the table isn't drawn at all.
  const rows = PREMIUM_FORMS.map((f) => premiumFigures(doc, f)).filter((f): f is PremiumFormFigures => f !== null && f.watched > 0);
  const tabled = own !== null && own.watched > 0;
  const ordered = [...rows.filter((r) => r.form === form), ...rows.filter((r) => r.form !== form)];
  const refunds = own?.refunds_now;
  // The column shows once the night's figures carry it; a doc from before shows the table as it was.
  const decidedColumn = rows.some((r) => r.decided_in !== undefined);

  return (
    <PageSection
      id="premium-sample"
      title="Premium processing, in our sample"
      foldOnPhone
      // On an I-129 page it's what people came for; elsewhere it opens when asked for.
      foldOnWide={form !== "I-129"}
      foldLine={
        lead?.decidedIn
          ? `A premium ${form} is usually decided in ${formatInt(lead.decidedIn.days)} business ${lead.decidedIn.days === 1 ? "day" : "days"}.`
          : lead?.met
            ? `USCIS met the ${lead.period}-business-day clock in ${lead.met.share}.`
            : `DHS counts ${dhsShare} of premium ${form} fees refunded for a missed clock.`
      }
      lede={tabled ? `Premium clocks our sample watched begin from ${from} to ${asOf}.` : undefined}
      className={className}
    >
      <LeadFigures lead={lead} form={form} />{" "}
      <div className="mt-6 max-w-3xl">
        {checks ? <p className="text-lg leading-relaxed">{keepWhole(checks)}</p> : null}{" "}
        {/* DHS's count, beside the sample's own miss rate; where the sample has none, DHS's count leads above. */}
        {lead?.missed ? (
          <p className="mt-3 text-base leading-relaxed">
            <KeepWhole>
              {`DHS's own count: USCIS refunded ${formatInt(dhs.refunds)} premium ${form} fees a year for missing the clock, ${dhsShare} of ${formatInt(dhs.requests)} requests (the average of ${DHS_PREMIUM_REFUNDS.years}, in DHS's proposal of ${formatAsOf(DHS_PREMIUM_REFUNDS.asOf)}).`}
            </KeepWhole>
          </p>
        ) : null}{" "}
        {refunds && refunds.n > 0 && refunds.median_days !== null ? (
          <p className="mt-3 text-base leading-relaxed">
            <KeepWhole>
              {`What a refund leads to: ${formatInt(refunds.n)} premium ${form}s in our sample show “Premium Processing Fee Will Be Refunded” as their newest status, the refund dated by USCIS a median of ${months(refunds.median_days)} before ${asOf}${refunds.over_a_year > 0 ? `, ${formatInt(refunds.over_a_year)} of them over a year` : ""}. A refund doesn't come with a decision, and these cases are still waiting.`}
            </KeepWhole>
          </p>
        ) : null}
      </div>{" "}
      {tabled ? (
        <ScrollBox cue label="Premium clocks in our sample, by form" className="mt-6 border-t-2 border-[var(--object-border)]">
          <table className={`w-full ${decidedColumn ? "sm:min-w-[860px]" : "sm:min-w-[720px]"} border-collapse text-left text-base`}>
            <caption className="sr-only">{`Premium clocks our sample watched begin from ${from} to ${asOf}, by form: ${decidedColumn ? "how long a premium case usually takes to be decided, " : ""}how many USCIS acted on within 5 and 10 business days and by the period's last day, how many of those it approved and asked for evidence on, and the refunds standing now`}</caption>
            <thead className="dark border-b border-black bg-[#141414] text-foreground">
              <tr>
                <th scope="col" className="px-3 py-3 max-sm:px-2 text-sm font-bold">Form and its clock{" "}</th>
                {decidedColumn ? <th scope="col" className="px-3 py-3 max-sm:px-2 text-sm font-bold">Usually decided in{" "}</th> : null}
                <th scope="col" className="px-3 py-3 text-right text-sm font-bold max-sm:hidden">Clocks watched{" "}</th>
                <th scope="col" className="px-3 py-3 text-sm font-bold max-sm:hidden">Acted on within 5 business days{" "}</th>
                <th scope="col" className="px-3 py-3 text-sm font-bold max-sm:hidden">Within 10{" "}</th>
                <th scope="col" className="px-3 py-3 max-sm:px-2 text-sm font-bold">By the last day{" "}</th>
                <th scope="col" className="px-3 py-3 text-right text-sm font-bold max-sm:hidden">Refunds standing now{" "}</th>
              </tr>
            </thead>
            <tbody className="bg-card">
              {ordered.map((f) => {
                const five = f.checks.find((c) => c.days === 5);
                const ten = f.checks.find((c) => c.days === 10);
                const period = f.periods[0];
                const row = premiumLead(f, doc.floor);
                const d = f.decided_in;
                return (
                  <tr key={f.form} className={`border-t-2 border-border/30 max-sm:[&>td]:align-top ${f.form === form ? "bg-tint" : ""}`}>
                    <th scope="row" className="px-3 py-3 max-sm:px-2 font-semibold max-sm:align-top">
                      <KeepWhole>{f.form}</KeepWhole>{" "}
                      <span className="block text-sm font-normal text-muted-foreground">{keepWhole(PERIOD_WORDS[f.form])}</span>{" "}
                      {WHO_CAN_BUY[f.form] ? (
                        <span className="block text-sm font-normal text-muted-foreground">{keepWhole(WHO_CAN_BUY[f.form]!)}</span>
                      ) : null}{" "}
                      <FoldedFigures
                        wrap
                        items={[
                          { key: "watched", label: "Clocks watched", value: formatInt(f.watched) },
                          { key: "five", label: "Within 5 business days", value: <ShareCell acted={five?.acted ?? 0} watched={five?.watched ?? 0} floor={doc.floor} /> },
                          { key: "ten", label: "Within 10", value: <ShareCell acted={ten?.acted ?? 0} watched={ten?.watched ?? 0} floor={doc.floor} /> },
                          { key: "refunds", label: "Refunds standing now", value: formatInt(f.refunds_now.n) },
                        ]}
                      />
                    </th>
                    {decidedColumn ? (
                      <td className="px-3 py-3 max-sm:px-2 tabular-nums">
                        {row?.decidedIn ? (
                          <b>{`${formatInt(row.decidedIn.days)} business ${row.decidedIn.days === 1 ? "day" : "days"}`}</b>
                        ) : (
                          <span className="text-muted-foreground">
                            {/* Too few watched to show a day, fewer than half decided so far, or too few watched that long. */}
                            {!d || d.cases === 0
                              ? "None yet"
                              : d.cases < doc.floor
                                ? `Too few (${formatInt(d.cases)})`
                                : d.decided * 2 < d.cases
                                  ? `Under half decided (of ${formatInt(d.cases)})`
                                  : `Too few watched that long (${formatInt(d.cases)})`}
                          </span>
                        )}{" "}
                      </td>
                    ) : null}
                    <td className="px-3 py-3 text-right tabular-nums max-sm:hidden">{formatInt(f.watched)}{" "}</td>
                    <td className="px-3 py-3 tabular-nums max-sm:hidden">
                      <ShareCell acted={five?.acted ?? 0} watched={five?.watched ?? 0} floor={doc.floor} />{" "}
                    </td>
                    <td className="px-3 py-3 tabular-nums max-sm:hidden">
                      <ShareCell acted={ten?.acted ?? 0} watched={ten?.watched ?? 0} floor={doc.floor} />{" "}
                    </td>
                    <td className="px-3 py-3 max-sm:px-2 tabular-nums">
                      <ShareCell acted={period?.acted ?? 0} watched={period?.watched ?? 0} floor={doc.floor} />{" "}
                      {row?.met?.split ? (
                        <span className="block text-sm text-muted-foreground">
                          {`approved ${row.met.split.approvedShare}, evidence asked ${row.met.split.evidenceShare}`}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums max-sm:hidden">{formatInt(f.refunds_now.n)}{" "}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ScrollBox>
      ) : null}{" "}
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
            {`Our sample reads a spread of USCIS receipt numbers on USCIS's case status page, since ${from}. A clock begins at “Case Was Changed To A Premium Processing Case” or “Request For Premium Processing Services Was Received” (the I-129 and I-140), at “Premium Processing Clock Started for My Case”, and at each restart after an answer. The clock for an I-539 or an I-765 waits for every prerequisite, so only “Clock Started” or a restart begins theirs.`}
          </KeepWhole>
        </p>{" "}
        <p className="mt-2">
          <KeepWhole>
            {`A clock counts only when we first saw it within ${doc.slack} business days of its start, so a case first read weeks into its clock never passes for a quick one, and it counts from the day we first looked. USCIS's own date dates each status when its words give one. “Case Was Changed” gives none, so it's dated by the middle of our two looks either side, when those were at most four days apart. The page may change a day or more after USCIS received the I-907, which can only make USCIS look a little quicker.`}
          </KeepWhole>
        </p>{" "}
        <p className="mt-2">
          <KeepWhole>
            {`Acted on means what the rule counts: an approval, a denial, a request for evidence or a notice of intent to deny. A request for evidence or a notice meets the clock but decides nothing, so the clocks met show approvals and requests apart. A share shows once ${formatInt(doc.floor)} clocks were watched that long, with its 95% range. USCIS's page never says an I-140's classification, so its clock is read at 15 business days. A refund status doesn't say why: USCIS also refunds the fee when it rejects the I-907 or suspends premium processing, and it may keep the fee without a word when it opens a fraud investigation. Business days leave out weekends and federal holidays.`}
          </KeepWhole>
        </p>{" "}
        <p className="mt-2">
          <KeepWhole>
            {`Usually decided in: each case's first premium clock we watched begin, timed to its first approval or denial, whatever came between. A request for evidence, the time its answer took, and a refund all count in that time. It's the first business day by which half of those watched that long were decided, from ${formatInt(doc.floor)} or more, so a case still waiting counts for as long as we've watched it. Missed: the clocks watched to the last day that USCIS hadn't acted on by then, each followed to what came next, and for those decided since, the business days past the clock's last day.`}
          </KeepWhole>
        </p>{" "}
        <p className="mt-2">
          {`The sample isn't every case. A premium case decided before our first look shows only its decision, so the sample can't count the cases that met the clock unseen, and can't give a refund rate the way DHS's count does. DHS's figures are from its tables 5 and 6, as filed on December 14, 2026.`}
        </p>
      </FinePrint>
    </PageSection>
  );
}
