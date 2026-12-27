import type { ReactNode } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import { personThenJob, type CaseNameParts } from "@convex/lib/caseLabel";

/** Whether there's anything to say under a case's heading, so a row draws no empty line. */
export const hasWho = (c: CaseNameParts): boolean => personThenJob(c).some(Boolean);

/**
 * The line under a case's heading, on every list of cases: the person, then their job ("R. Patel, Data Engineer"), so two
 * cases at one employer are told apart and a narrow row cuts the job before the name. The person is a client's name: the
 * privacy mask blurs it and leaves the job.
 */
export function CaseWho({ c }: { c: CaseNameParts }): ReactNode {
  const [person, job] = personThenJob(c);
  return (
    <>
      {person ? (
        <span className="text-foreground" data-private>
          {person}
        </span>
      ) : null}
      {person && job ? ", " : null}
      {job ? <span>{keepWhole(job)}</span> : null}
    </>
  );
}
