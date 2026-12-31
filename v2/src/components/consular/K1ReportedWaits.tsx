import { EnvelopeSimpleIcon, HourglassMediumIcon } from "@phosphor-icons/react/ssr";

import { Figure, FigureRow } from "@/components/data/FigureRow";
import { KeepWhole } from "@/components/ui/keep-whole";
import { getEveryPostReports } from "@/lib/db/reportedSummary";
import type { K1View } from "@/lib/consularReportView";
import { formatInt } from "@/lib/format";
import { averageWords } from "@/lib/reportedSummary";
import { softFail } from "@/lib/softRead";
import { SELF_REPORTED } from "@convex/lib/consularReport";
import { longDate } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** How many reports a step needs before one consulate's page shows it. */
const AT_A_CONSULATE_FLOOR = 5;

const note = (what: string, n: number, asOf: string, place: string | undefined, spread: K1View["petition"]) => {
  const words = averageWords(spread);
  return `Typical time over ${formatInt(n)} K-1 cases people reported${place ? ` at ${place}` : ""} whose ${what} in the last year, as of ${longDate(asOf) ?? asOf}${words ? `: ${words}` : ""}. ${SELF_REPORTED}.`;
};

/** The two waits a K-1 has before the consulate's own steps, from people's reports; each needs enough of them. */
export function K1ReportedWaitsView({ k1, asOf, place, className = "mt-14" }: { k1: K1View; asOf: string; place?: string; className?: string }) {
  const { petition, interview } = k1;
  return (
    <section className={className} aria-labelledby="k1-reported">
      <h2 id="k1-reported" className={SECTION_TITLE}>
        <KeepWhole>{"What people with a K-1 report"}</KeepWhole>
      </h2>{" "}
      <FigureRow className="mt-6">
        {petition.median !== null && petition.n !== null ? (
          <Figure kind="community" icon={<EnvelopeSimpleIcon weight="bold" />} label="I-129F filed to approved" value={`${formatInt(petition.median)} days`} note={note("I-129F was approved", petition.n, asOf, place, petition)} />
        ) : null}{" "}
        {interview.median !== null && interview.n !== null ? (
          <Figure kind="community" icon={<HourglassMediumIcon weight="bold" />} label="I-129F approved to the interview" value={`${formatInt(interview.median)} days`} note={note("interview was held", interview.n, asOf, place, interview)} />
        ) : null}
      </FigureRow>
    </section>
  );
}

/** The steps at one consulate with enough reports of their own; null when neither has. */
export function k1AtConsulate(k1: K1View | null): K1View | null {
  if (!k1) return null;
  const enough = (step: K1View["petition"]) => (step.n !== null && step.n >= AT_A_CONSULATE_FLOOR ? step : { n: null, median: null });
  const petition = enough(k1.petition);
  const interview = enough(k1.interview);
  return petition.n === null && interview.n === null ? null : { ...k1, petition, interview };
}

/** On the I-129F's page. Nothing until enough people report (K1_PETITION_DATES_OPEN), or when the read fails. */
export async function K1ReportedWaits() {
  const got = await getEveryPostReports().catch(softFail("K1ReportedWaits", null));
  return got?.all.k1 ? <K1ReportedWaitsView k1={got.all.k1} asOf={got.all.today} /> : null;
}
