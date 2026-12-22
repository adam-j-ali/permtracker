import { EnvelopeSimpleIcon, HourglassMediumIcon } from "@phosphor-icons/react/ssr";

import { Figure, FigureRow } from "@/components/data/FigureRow";
import { KeepWhole } from "@/components/ui/keep-whole";
import { getEveryPostReports } from "@/lib/db/reportedSummary";
import type { K1View } from "@/lib/consularReportView";
import { formatInt } from "@/lib/format";
import { softFail } from "@/lib/softRead";
import { SELF_REPORTED } from "@convex/lib/consularReport";
import { longDate } from "@convex/lib/months";

const note = (what: string, n: number, asOf: string) =>
  `Median over ${formatInt(n)} K-1 cases people reported whose ${what} in the last year, as of ${longDate(asOf) ?? asOf}. ${SELF_REPORTED}.`;

/** The two waits a K-1 has before the consulate's own steps, from people's reports; each needs enough of them. */
export function K1ReportedWaitsView({ k1, asOf }: { k1: K1View; asOf: string }) {
  const { petition, interview } = k1;
  return (
    <section className="mt-14" aria-labelledby="k1-reported">
      <h2 id="k1-reported" className="font-heading text-2xl font-bold sm:text-3xl">
        <KeepWhole>{"What people with a K-1 report"}</KeepWhole>
      </h2>{" "}
      <FigureRow className="mt-6">
        {petition.median !== null && petition.n !== null ? (
          <Figure kind="community" icon={<EnvelopeSimpleIcon weight="bold" />} label="I-129F filed to approved" value={`${formatInt(petition.median)} days`} note={note("I-129F was approved", petition.n, asOf)} />
        ) : null}{" "}
        {interview.median !== null && interview.n !== null ? (
          <Figure kind="community" icon={<HourglassMediumIcon weight="bold" />} label="I-129F approved to the interview" value={`${formatInt(interview.median)} days`} note={note("interview was held", interview.n, asOf)} />
        ) : null}
      </FigureRow>
    </section>
  );
}

/** On the I-129F's page. Nothing until enough people report (K1_PETITION_DATES_OPEN), or when the read fails. */
export async function K1ReportedWaits() {
  const got = await getEveryPostReports().catch(softFail("K1ReportedWaits", null));
  return got?.all.k1 ? <K1ReportedWaitsView k1={got.all.k1} asOf={got.all.today} /> : null;
}
