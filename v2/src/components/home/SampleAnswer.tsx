import { IntentLink } from "@/components/ui/intent-link";
import { BellRingingIcon } from "@phosphor-icons/react/ssr";

import { StageTag } from "@/components/data/ExpectedSign";
import { formatMonth } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import type { HomeSample } from "@/lib/homeSample";

/**
 * The case box's answer, drawn for a real filing month under the box: how much of the line is ahead, when the case is
 * likely decided and the email that follows it. Live figures from the estimator the case pages use, said to be an example.
 */
export function SampleAnswer({ sample, waiting }: { sample: HomeSample; /** Everyone still waiting, for the line's length. */ waiting: number | null }) {
  const month = sample.filed.slice(0, 7);
  const ahead = waiting && waiting > sample.casesAhead ? (sample.casesAhead / waiting) * 100 : null;
  return (
    <div className="mt-6 border-t-2 border-border pt-4" data-answer="">
      <p className="text-sm text-soft">
        If you filed in{" "}
        <IntentLink href={`/perm-queue/${month}`} className="link whitespace-nowrap">
          {`mid-${formatMonth(month)}`}
        </IntentLink>
        , you&apos;d see
      </p>{" "}
      {ahead !== null ? (
        <div aria-hidden="true" className="relative mt-3 h-5 border-2 border-foreground bg-card">
          <span className="block h-full bg-data-info" style={{ width: `${ahead}%` }} />
          <span className="absolute -inset-y-1.5 w-3 -translate-x-1/2 border-2 border-foreground bg-primary" style={{ left: `${ahead}%` }} />
        </div>
      ) : null}{" "}
      <dl className="mt-3 grid grid-cols-2 gap-x-4 [&>*]:min-w-0">
        <div>
          <dt className="text-sm text-soft">Cases ahead</dt>{" "}
          <dd className="m-0 font-heading text-xl font-bold leading-tight tabular-nums sm:text-2xl">{formatInt(sample.casesAhead)}</dd>
        </div>{" "}
        <div>
          <dt className="text-sm text-soft">Likely decided</dt>{" "}
          <dd className="m-0 text-balance font-heading text-xl font-bold leading-tight sm:text-2xl">{sample.likely}</dd>
        </div>
      </dl>{" "}
      {sample.stage ? <StageTag stage={sample.stage} className="mt-3" /> : null}{" "}
      <p className="mt-3 flex items-center gap-2 text-base font-semibold">
        <BellRingingIcon aria-hidden="true" weight="bold" className="size-6 shrink-0" /> <span>And an email the day it moves</span>
      </p>
    </div>
  );
}
