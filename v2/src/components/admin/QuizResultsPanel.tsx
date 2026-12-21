"use client";

/**
 * The green card quiz's finished runs over the last 30 days, by result and by the page that opened it
 * (convex/quizResults.ts): anonymous counts, nothing about who took the quiz. Read once by the admin page and handed
 * down.
 */

import type { FunctionReturnType } from "convex/server";

import type { api } from "@convex/_generated/api";
import { longDate } from "@convex/lib/months";
import { NO_FIT, QUIZ_FROMS, isQuizFrom, quizResultCodes, type QuizFrom } from "@convex/lib/quizResults";
import { formatInt } from "@/lib/format";
import { keepWhole } from "@/components/ui/keep-whole";
import { ScrollBox } from "@/components/ui/scroll-box";
import { Skeleton } from "@/components/ui/skeleton";
import type { CategoryCode } from "@/lib/visaChooser";

export type QuizResults = FunctionReturnType<typeof api.quizResults.forAdmin>;

/** Each opening page by what the reader saw there. */
const FROM_LABEL: Record<QuizFrom, string> = {
  perm: "PERM wait",
  pwd: "Wage request wait",
  timeline: "Timeline calculator",
  bulletin: "Visa bulletin",
  direct: "Direct",
};

const CODE_LABEL: Record<CategoryCode, string> = {
  EB1A: "EB-1A",
  EB1B: "EB-1B",
  EB1C: "EB-1C",
  EB2: "EB-2",
  EB2NIW: "EB-2 NIW",
  EB3: "EB-3",
  EW3: "EB-3 Other Workers",
};

const resultLabel = (fits: string) =>
  fits === NO_FIT ? "No category fits" : quizResultCodes(fits).map((c) => CODE_LABEL[c]).join(", ");

type Line = { fits: string; byFrom: Record<QuizFrom, number>; total: number };

const zeros = (): Record<QuizFrom, number> => ({ perm: 0, pwd: 0, timeline: 0, bulletin: 0, direct: 0 });

/** One line per result, its count from each page, the most common first. */
export function quizLines(rows: QuizResults["rows"]): { lines: Line[]; byFrom: Record<QuizFrom, number>; total: number } {
  const lines = new Map<string, Line>();
  const byFrom = zeros();
  let total = 0;
  for (const r of rows) {
    if (!isQuizFrom(r.from)) continue;
    const line = lines.get(r.fits) ?? { fits: r.fits, byFrom: zeros(), total: 0 };
    line.byFrom[r.from] += r.count;
    line.total += r.count;
    lines.set(r.fits, line);
    byFrom[r.from] += r.count;
    total += r.count;
  }
  return { lines: [...lines.values()].sort((a, b) => b.total - a.total || a.fits.localeCompare(b.fits)), byFrom, total };
}

export function QuizResultsPanel({ data }: { data: QuizResults | undefined }) {
  if (data === undefined) return <Skeleton className="h-48" />;
  const { lines, byFrom, total } = quizLines(data.rows);
  const since = longDate(data.since) ?? data.since;
  return (
    <section aria-labelledby="quiz-results-h" className="space-y-3">
      <h2 id="quiz-results-h" className="font-heading text-xl font-bold">
        Green card quiz
      </h2>{" "}
      <p className="text-base text-muted-foreground">
        {`${formatInt(total)} finished since ${since}, by result and by the page that opened the quiz. Anonymous counts only.`}
        {data.capped ? " The read stopped at its cap, so these are a floor." : ""}
      </p>{" "}
      {lines.length > 0 ? (
        <ScrollBox label="Green card quiz results">
          <table className="pin-first w-full min-w-[48rem] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b-2 border-border">
                <th scope="col" className="py-2 pr-3 font-bold">
                  {"Result "}
                </th>
                {QUIZ_FROMS.map((f) => (
                  <th key={f} scope="col" className="py-2 pr-3 text-right font-bold">
                    {`${FROM_LABEL[f]} `}
                  </th>
                ))}
                <th scope="col" className="py-2 text-right font-bold">
                  {"Total "}
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.fits} className="border-b border-border/40">
                  <th scope="row" className="py-2 pr-3 font-normal">
                    {keepWhole(`${resultLabel(l.fits)} `)}
                  </th>
                  {QUIZ_FROMS.map((f) => (
                    <td key={f} className="py-2 pr-3 text-right tabular-nums">
                      {`${formatInt(l.byFrom[f])} `}
                    </td>
                  ))}
                  <td className="py-2 text-right font-bold tabular-nums">{`${formatInt(l.total)} `}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-border">
                <th scope="row" className="py-2 pr-3 font-bold">
                  {"Every result "}
                </th>
                {QUIZ_FROMS.map((f) => (
                  <td key={f} className="py-2 pr-3 text-right font-bold tabular-nums">
                    {`${formatInt(byFrom[f])} `}
                  </td>
                ))}
                <td className="py-2 text-right font-bold tabular-nums">{`${formatInt(total)} `}</td>
              </tr>
            </tfoot>
          </table>
        </ScrollBox>
      ) : null}
    </section>
  );
}
