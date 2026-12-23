import type { FunctionReturnType } from "convex/server";

import type { api } from "@convex/_generated/api";
import { GRACE_DAYS, MIN_GRADED, SMALL, type TotalGroup } from "@convex/lib/estimateTotals";
import { ScrollBox } from "@/components/ui/scroll-box";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatDay } from "@/lib/dolFormat";
import { formatInt, formatWholeShare } from "@/lib/format";

export type UscisTotals = FunctionReturnType<typeof api.estimateRecords.uscisTotals>;

const NAMES: Record<TotalGroup, string> = {
  i140: "I-140, our range",
  "i140-posted": "I-140, USCIS's posted time",
  i485: "I-485, our range",
  "i485-posted": "I-485, USCIS's posted time",
};
const people = (n: number | null) => (n === null ? `fewer than ${SMALL}` : formatInt(n));

/**
 * The I-140 and I-485 ranges people were shown on their own cases, graded as totals (convex/lib/estimateTotals.ts):
 * a share only once enough ranges have ended, and before that how many are recorded and the day one can be read.
 */
export function UscisEstimateGrades({ totals }: { totals: UscisTotals }) {
  if (!totals || totals.rows.length === 0) return null;
  return (
    <section aria-labelledby="uscis-h" className="mt-12">
      <h2 id="uscis-h" className="font-heading text-2xl font-bold sm:text-3xl">
        <KeepWhole>The I-140 and I-485 estimates</KeepWhole>
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base text-soft">
        <KeepWhole>
          {"The first range each person's own case page showed for the step, written down that week and set against the " +
            `decision date on the case. A range is graded ${GRACE_DAYS} days after it ends, and a case with no decision by then counts as a miss.`}
        </KeepWhole>
      </p>{" "}
      <ScrollBox cue label="The I-140 and I-485 estimates" className="mt-4">
        <table className="w-full min-w-[40rem] border-collapse text-left text-base">
          <thead>
            <tr className="border-b-2 border-border">
              <th scope="col" className="py-2 pr-3 font-bold">Estimate{" "}</th>
              <th scope="col" className="py-2 pr-3 text-right font-bold">Written down{" "}</th>
              <th scope="col" className="py-2 pr-3 text-right font-bold">Graded{" "}</th>
              <th scope="col" className="py-2 pr-3 text-right font-bold">Set apart{" "}</th>
              <th scope="col" className="py-2 font-bold">Decided inside the range{" "}</th>
            </tr>
          </thead>
          <tbody>
            {totals.rows.map((r) => (
              <tr key={r.group} className="border-b border-border/40 align-top">
                <th scope="row" className="py-2 pr-3 font-normal"><KeepWhole>{NAMES[r.group]}</KeepWhole>{" "}</th>
                <td className="py-2 pr-3 text-right tabular-nums">{people(r.recorded)}{" "}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{people(r.graded)}{" "}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{people(r.exceptions)}{" "}</td>
                <td className="py-2">{gradeWords(r)}{" "}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>{" "}
      <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
        <KeepWhole>
          {"Set apart: cases that met a request for evidence, a notice of intent to deny or a move to another USCIS " +
            "office, which no range allows for. Premium processing isn't graded, since its days are USCIS's own guarantee. " +
            `Short ranges end first, so early grades lean on them. Counted ${formatDay(totals.on) ?? totals.on}.`}
        </KeepWhole>
      </p>
    </section>
  );
}

/** The share, or why there isn't one yet and when it can be read. */
export function gradeWords(r: NonNullable<UscisTotals>["rows"][number]): string {
  if (r.grade && r.graded) {
    const { inside, early, late, undecided } = r.grade;
    return `${formatWholeShare(inside / r.graded)}: ${formatInt(inside)} inside, ${formatInt(early)} before it, ${formatInt(late)} after it, ${formatInt(undecided)} with no decision yet`;
  }
  return r.readableOn
    ? `Too early to read. Enough ranges will have ended by ${formatDay(r.readableOn) ?? r.readableOn} at the soonest`
    : `Too early to read. It takes ${MIN_GRADED} graded ranges`;
}
