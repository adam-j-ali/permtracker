import { ScrollBox } from "@/components/ui/scroll-box";
import { LEVEL_PERCENTILES, WAGE_RULE_FINAL, proposedFloors, type LevelWage } from "@/lib/wageProposal";
import { longDate } from "@convex/lib/months";

/**
 * What DOL's final wage rule (FR doc 2026-25225, from Feb 9 2027) does to the four levels for the job and area on
 * screen.
 *
 * WHO IT'S FOR. Someone with an offer or a pending case who has heard "the wage rule" and wants one answer: what
 * will the floor for my job be. The table puts today's figure beside what today's figures say about the new levels,
 * in dollars, and says "about" and "above" where that's all that can be said (src/lib/wageProposal.ts).
 *
 * IT NEVER SAYS THE NEW LEVELS ARE IN FORCE BEFORE THEY ARE: until the effective date the levels that apply are
 * today's, and the note under the table says so.
 */

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
/** "52nd", "34th", "88th". */
const nth = (n: number) => {
  const tail = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${tail}`;
};

export function WageProposalTable({ levels }: { levels: readonly LevelWage[] }) {
  const floors = proposedFloors(levels);
  if (!floors) return null;
  const effective = longDate(WAGE_RULE_FINAL.effectiveOn) ?? WAGE_RULE_FINAL.effectiveOn;
  return (
    <section aria-labelledby="wage-proposal" className="mt-10 border-t-2 border-border pt-6">
      <h3 id="wage-proposal" className="font-heading text-xl font-bold">
        From {effective}, under DOL&apos;s final wage rule
      </h3>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
        DOL&apos;s final rule moves all four levels up the pay scale. It applies to wage requests submitted and LCAs filed
        from {effective}. Anything DOL approved before keeps its wage. The figures below read the new levels against
        today&apos;s.
      </p>{" "}
      <ScrollBox cue label="Each wage level today and from February 9, 2027" className="mt-4">
        <table className="w-full border-collapse sm:min-w-[520px] border-t-2 border-[var(--object-border)] text-left text-sm sm:text-base">
          <caption className="sr-only">Each wage level for this job and area: today&apos;s figure, and what the final rule makes it</caption>
          <thead className="bg-sage">
            <tr>
              <th scope="col" className="px-1.5 py-3 sm:px-3 text-sm font-bold">Level{" "}</th>
              <th scope="col" className="px-1.5 py-3 sm:px-3 text-sm font-bold">Today{" "}</th>
              <th scope="col" className="px-1.5 py-3 sm:px-3 text-sm font-bold">From Feb 9, 2027{" "}</th>
            </tr>
          </thead>
          <tbody>
            {floors.map((f) => (
              <tr key={f.level} className="border-t-2 border-border/40 align-top">
                <th scope="row" className="px-1.5 py-3 sm:px-3 text-left">
                  <span className="block font-heading font-bold">{`Level ${f.level} `}</span>{" "}
                  <span className="block text-sm font-normal text-soft">
                    {`${nth(LEVEL_PERCENTILES[f.level].today)} to ${nth(LEVEL_PERCENTILES[f.level].proposed)} percentile `}
                  </span>
                </th>
                <td className="px-1.5 py-3 sm:px-3 tabular-nums">{`${usd(f.today.yearly)} `}</td>
                <td className="px-1.5 py-3 sm:px-3">
                  {f.proposed.kind === "unknown" ? (
                    <span>Higher than today. DOL publishes no figure that high yet. </span>
                  ) : (
                    <>
                      <span className="font-semibold tabular-nums">{`${f.proposed.kind === "about" ? "About" : "Above"} ${usd(f.proposed.yearly)} `}</span>{" "}
                      <span className="block text-sm text-soft">
                        {`${f.risePct}% ${f.proposed.kind === "about" ? "more" : "more at least"}: today's Level ${f.proposed.like} `}
                      </span>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>{" "}
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-soft">
        Why &quot;about&quot;: DOL measures Levels I and IV from its wage survey and sets II and III evenly between them, so
        today&apos;s Level II is near the 34th percentile, never exactly on it. The levels in force are today&apos;s until{" "}
        {effective}. Source: the final rule,{" "}
        <a href={WAGE_RULE_FINAL.url} target="_blank" rel="noopener noreferrer" className="link">
          Federal Register document {WAGE_RULE_FINAL.doc}
        </a>
        .
      </p>
    </section>
  );
}
