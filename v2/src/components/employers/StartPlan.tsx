import { IntentLink } from "@/components/ui/intent-link";

import { KeepWhole } from "@/components/ui/keep-whole";
import type { ProcessingTimesSnapshot } from "@/lib/db/processingTimes";
import { dolNow, dolPwdMonths, dolPwdNow } from "@/lib/dolNow";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";
import { DAYS_PER_MONTH_2DP } from "@convex/lib/time";

/** Recruitment before the PERM can be filed: the job order and notices, then the 30-day quiet period. */
const RECRUITMENT: [number, number] = [2, 3];

const months = ([lo, hi]: [number, number]) => (lo === hi ? `${lo}` : `${lo} to ${hi}`);

/**
 * How early an employer has to start: DOL's wage-request wait, recruitment, then DOL's average PERM wait, added up.
 * Both DOL figures are live and dated; without either one the section isn't drawn, never a total with a part typed.
 */
export function StartPlan({ times }: { times: ProcessingTimesSnapshot | null }) {
  const wage = dolPwdMonths(times);
  const perm = dolNow(times);
  const wageAsOf = dolPwdNow(times).asOf;
  if (!wage || perm.days === null || !perm.asOf || !wageAsOf) return null;
  const decision = Math.round(perm.days / DAYS_PER_MONTH_2DP);
  const parts: { key: string; name: string; range: [number, number]; fill: string }[] = [
    { key: "wage", name: "DOL's wage request", range: wage, fill: "bg-chart-blue" },
    { key: "recruit", name: "Recruitment", range: RECRUITMENT, fill: "bg-chart-orange" },
    { key: "perm", name: "DOL's average PERM wait", range: [decision, decision], fill: "bg-chart-yellow" },
  ];
  const total: [number, number] = [
    parts.reduce((n, p) => n + p.range[0], 0),
    parts.reduce((n, p) => n + p.range[1], 0),
  ];
  const dated = wageAsOf === perm.asOf ? `DOL's figures of ${perm.asOf}` : `DOL's figures of ${wageAsOf} (wage requests) and ${perm.asOf} (PERM)`;
  return (
    <section aria-labelledby="start-title" className="mx-auto w-full max-w-5xl scroll-mt-24 px-4 py-14 sm:px-6" id="when-to-start">
      <h2 id="start-title" className={SECTION_TITLE}>
        When to start a case
      </h2>{" "}
      <p className="mt-3 max-w-2xl text-lg leading-relaxed">
        <KeepWhole>{`Start about ${months(total)} months before you need the PERM certified, by ${dated}.`}</KeepWhole>
      </p>{" "}
      {/* The key under the bar says what each length is, in words, so the bar itself is drawing only. */}
      <div aria-hidden="true" className="mt-5 flex w-full border-2 border-border">
        {parts.map((p) => (
          <div
            key={p.key}
            className={cn("flex h-12 min-w-14 items-center justify-center text-sm font-bold text-black tabular-nums", p.fill)}
            style={{ flexGrow: (p.range[0] + p.range[1]) / 2, flexBasis: 0 }}
          >
            {months(p.range)}
          </div>
        ))}
      </div>{" "}
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-base">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-2">
            <span aria-hidden="true" className={cn("size-4 shrink-0 border-2 border-border", p.fill)} />{" "}
            <span>
              <KeepWhole>{`${p.name}: ${months(p.range)} months`}</KeepWhole>
            </span>{" "}
          </li>
        ))}
      </ul>{" "}
      <p className="mt-3 max-w-2xl text-sm text-soft">A case DOL audits takes longer.</p>{" "}
      <p className="mt-5 max-w-2xl text-base leading-relaxed">
        <KeepWhole>{"An H-1B worker near the six-year limit? A one-year extension past year six needs the PERM or the I-140 filed at least 365 days before the extension starts."}</KeepWhole>{" "}
        <IntentLink href="/tools/h1b-six-year-limit" className="link inline-flex min-h-11 items-center font-bold">
          <KeepWhole>Work out the H-1B dates</KeepWhole>
        </IntentLink>
      </p>{" "}
      <p>
        <IntentLink href="/tools/perm-timeline-calculator" className="link inline-flex min-h-11 items-center font-bold">
          Put in your own dates
        </IntentLink>
      </p>
    </section>
  );
}
