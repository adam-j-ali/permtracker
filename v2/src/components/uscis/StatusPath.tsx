import { IntentLink } from "@/components/ui/intent-link";

import { keepWhole } from "@/components/ui/keep-whole";
import { formatDays } from "@/lib/format";
import { CASE_STATUS_MARK } from "@/lib/statusTone";
import { SAMPLE_GROUP_TINT } from "@/lib/uscisSample";
import { groupOf, nextShare, type PathStep } from "@/lib/uscisNext";

/**
 * A form's usual road as a picture (src/lib/uscisNext.ts mainPath): each step a box on one line down the page, with
 * the share of cases that took it from the step before and their median days, and the other ways cases went beside
 * it. Drawn in HTML so every word keeps its size on a phone; the colours follow each status's kind.
 */
export function StatusPath({
  steps,
  label,
  hrefOf,
  belowStep,
}: {
  steps: readonly PathStep[];
  label: string;
  /** The status's own page, when it has one: its title links there. */
  hrefOf?: (status: string) => string | null;
  /** A line under a step, what to do at it. */
  belowStep?: (status: string) => string | null;
}) {
  if (steps.length < 2) return null;
  return (
    <ol aria-label={label} className="mt-5 grid max-w-2xl grid-cols-1">
      {steps.map((s, i) => {
        const tint = SAMPLE_GROUP_TINT[groupOf(s.status) ?? "other"] ?? "flat";
        const href = hrefOf?.(s.status);
        const note = belowStep?.(s.status);
        const share = s.n !== null && s.of ? nextShare(s.n, s.of).share : null;
        return (
          <li key={s.status} className="relative grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3">
            {/* The line between steps, and the step's dot in its status colour. */}
            <span aria-hidden="true" className="relative flex justify-center">
              {i < steps.length - 1 ? <span className="absolute bottom-0 top-3 w-0.5 bg-foreground" /> : null}
              <span className={`relative mt-2 block size-4 border-2 border-foreground ${CASE_STATUS_MARK[tint]}`} />
            </span>{" "}
            <div className={i < steps.length - 1 ? "pb-6" : ""}>
              {share ? (
                <p className="text-sm text-soft">{`Next for ${share} of cases that moved`}</p>
              ) : (
                <p className="text-sm text-soft">It starts with</p>
              )}{" "}
              <p className="font-heading text-lg font-bold leading-snug">
                {href ? (
                  <IntentLink href={href} className="link inline-flex min-h-11 items-center">
                    {keepWhole(s.status)}
                  </IntentLink>
                ) : (
                  keepWhole(s.status)
                )}
              </p>{" "}
              {s.median !== null ? <p className="text-sm text-soft">{`A median of ${formatDays(s.median)} later.`}</p> : null}{" "}
              {note ? <p className="mt-1 text-base leading-relaxed">{keepWhole(note)}</p> : null}{" "}
              {s.others.length > 0 && s.of ? (
                <p className="mt-1 text-sm leading-relaxed text-soft">
                  {`Or: ${s.others
                    .map((o) => `${o.status ? `“${o.status}”` : "any other status"} ${nextShare(o.n, s.of!).share}`)
                    .join(", ")}`}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
