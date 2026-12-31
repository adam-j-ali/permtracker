import { ClockCountdownIcon, MapPinIcon, SealCheckIcon, TrendUpIcon } from "@phosphor-icons/react/ssr";

import { BarRows } from "@/components/data/BarRows";
import { OutcomeBar } from "@/components/entities/EntityPageParts";
import { Card } from "@/components/uscis/OfficeQuestions";
import { KeepWhole } from "@/components/ui/keep-whole";
import { shownWait, type WaitLine } from "@/lib/entityTimes";
import { shortDate } from "@convex/lib/months";
import { formatApprovalRate, formatDollars, formatInt } from "@/lib/format";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { stateName } from "@/lib/usStateNames";
import { isComplete, moneyShort, type Ladder } from "@/lib/wageLadder";
import { approvedShareOfDecisions } from "@convex/lib/approval";

import { COMPOSITION_RATIO } from "./PayByYear";

/** Under this many decided cases a share says more about chance than about the job. */
const MIN_FOR_SHARE = 30;

/** What people ask next about a job: where it pays most, whether pay is rising, how its cases end, how long they take. */
export function JobAsks({ years, states, perm, pwd, record, period }: {
  years: readonly Ladder[];
  states: readonly Ladder[];
  perm: WaitLine | null;
  pwd: WaitLine | null;
  record: { total: number; certified: number; denied: number };
  period: string;
}) {
  const drawn = years.filter(isComplete);
  const [first, last] = [drawn[0], drawn[drawn.length - 1]];
  const counts = drawn.map((y) => y.count);
  // A job whose case count more than doubled is a different mix of jobs, so its pay isn't called a rise or a fall.
  const steady = drawn.length >= 2 && Math.max(...counts) / Math.max(1, Math.min(...counts)) < COMPOSITION_RATIO;
  const moved = first && last && steady ? ((last.p50! - first.p50!) / first.p50!) * 100 : null;
  const best = states.filter((s) => s.p50 !== null).sort((a, b) => b.p50! - a.p50!).slice(0, 3);
  const decided = record.certified + record.denied;
  const share = decided >= MIN_FOR_SHARE ? approvedShareOfDecisions(record.certified, record.denied) : null;
  const wait = perm ? shownWait(perm.own) : null;
  const request = pwd ? shownWait(pwd.own) : null;
  const cards = [
    best.length === 3 ? (
      <Card key="where" tint="bg-soft-info" icon={<MapPinIcon weight="duotone" />} q="Where does it pay the most?" href="#where" more="Every state">
        <BarRows
          label="The three states where half its certified offers paid the most"
          rows={best.map((s) => ({ key: s.key, label: stateName(s.key), value: s.p50!, text: moneyShort(s.p50!), tone: "info" as const }))}
        />
        <p>Half the offers there paid more than this.</p>
      </Card>
    ) : null,
    moved !== null ? (
      <Card key="moved" tint="bg-soft-good" icon={<TrendUpIcon weight="duotone" />} q="Is the pay going up?" figure={Math.abs(moved) < 1 ? "About the same" : `${moved > 0 ? "Up" : "Down"} ${Math.abs(moved).toFixed(0)}%`} href="#pay" more="Year by year">
        <p>{`Half paid more than ${formatDollars(last!.p50!)} in ${last!.label}, against ${formatDollars(first!.p50!)} in ${first!.label}.`}</p>
      </Card>
    ) : null,
    share !== null ? (
      <Card key="ended" tint="bg-soft-purple" icon={<SealCheckIcon weight="duotone" />} q="Do its cases get certified?" figure={formatApprovalRate(share)}>
        <p>{`Of those DOL certified or denied ${period}.`}</p>
        <OutcomeBar total={record.total} certified={record.certified} denied={record.denied} />
      </Card>
    ) : null,
    wait !== null ? (
      <Card key="long" tint="bg-soft-warn" icon={<ClockCountdownIcon weight="duotone" />} q="How long does DOL take?" figure={`${formatInt(wait)} days`} href="/perm-queue" more="Where DOL is today">
        <p>
          <KeepWhole>{`Half of the ${formatInt(perm!.own.n)} PERM cases decided in the year to ${shortDate(perm!.through)} took this long or less${perm!.everyone.p50 !== null ? `; for every job it was ${formatInt(perm!.everyone.p50)} days` : ""}.`}</KeepWhole>
        </p>
        {request !== null ? (
          <p>
            <KeepWhole>{`The wage request before it took ${formatInt(request)} days${pwd!.everyone.p50 !== null ? `, against ${formatInt(pwd!.everyone.p50)} for every job` : ""}.`}</KeepWhole>
          </p>
        ) : null}
      </Card>
    ) : null,
  ].filter((c) => c !== null);
  if (cards.length === 0) return null;
  return (
    <section aria-labelledby="job-asks" className="mt-12">
      <h2 id="job-asks" className={SECTION_TITLE}>What people ask about this job</h2>{" "}
      <ul className="mt-5 grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2 md:[&>li:last-child:nth-child(odd)]:col-span-2">{cards}</ul>
    </section>
  );
}
