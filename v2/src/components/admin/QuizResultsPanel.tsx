"use client";

/**
 * The green card quiz's finished runs over the last 30 days, by result and by the page that opened it
 * (convex/quizResults.ts): anonymous counts, nothing about who took the quiz. Read once by the admin page and handed
 * down.
 */

import type { FunctionReturnType } from "convex/server";

import type { api } from "@convex/_generated/api";
import { longDate } from "@convex/lib/months";
import {
  NO_FIT,
  QUIZ_ANSWER_CHOICES,
  QUIZ_FROMS,
  QUIZ_LEFT_SCREENS,
  QUIZ_LEFT_STEP,
  isQuizFrom,
  quizResultCodes,
  type QuizAnswerStep,
  type QuizFrom,
  type QuizLeftScreen,
} from "@convex/lib/quizResults";
import { formatInt } from "@/lib/format";
import { keepWhole } from "@/components/ui/keep-whole";
import { ScrollBox } from "@/components/ui/scroll-box";
import { Skeleton } from "@/components/ui/skeleton";
import type { CategoryCode } from "@/lib/visaChooser";
import { CARD_TITLE } from "@/lib/pageTitle";

export type QuizResults = FunctionReturnType<typeof api.quizResults.forAdmin>;

/** Each opening page by what the reader saw there. */
const FROM_LABEL: Record<QuizFrom, string> = {
  perm: "PERM wait",
  pwd: "Wage request wait",
  timeline: "Timeline calculator",
  bulletin: "Visa bulletin",
  "paused-employer": "Employer that stopped filing",
  month: "PERM filing month",
  case: "Waiting PERM case",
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

const zeros = () => Object.fromEntries(QUIZ_FROMS.map((f) => [f, 0])) as Record<QuizFrom, number>;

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
      <h2 id="quiz-results-h" className={CARD_TITLE}>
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
      ) : null}{" "}
      <QuizAnswers answers={data.answers ?? []} total={total} />{" "}
      <QuizLeft answers={data.answers ?? []} finished={total} />
    </section>
  );
}

/** Each question, the plain words the admin reads for it and each of its choices. */
const STEP_LABEL: Record<QuizAnswerStep, string> = {
  sponsor: "Who would sponsor them",
  job: "What the job requires",
  qualification: "What they hold",
  statement: "Statements ticked (any number)",
};
const CHOICE_LABEL: Record<string, string> = {
  employer: "A US employer",
  self: "Nobody, they'd self-petition",
  family: "Family",
  investment: "An investment",
  advanced: "Master's or higher",
  bachelors5: "Bachelor's plus 5 years",
  bachelors: "Bachelor's",
  "two-years": "2+ years' training or experience",
  "under-two": "Less than 2 years",
  "not asked": "Not asked (no employer)",
  acclaim: "Top of their field (EB-1A)",
  researcher: "Researcher or professor (EB-1B)",
  multinational: "Manager abroad (EB-1C)",
  exceptional: "Skill well above most (EB-2)",
  nationalInterest: "Work matters to the US (NIW)",
  none: "None ticked",
};

/**
 * Which answers finished quizzes chose, question by question, each counted on its own (never in combination), with
 * its share of the finished quizzes counted since answers began to be sent. Shows where people stop qualifying.
 */
function QuizAnswers({ answers, total }: { answers: { step: string; choice: string; count: number }[]; total: number }) {
  if (!answers.length) {
    return <p className="mt-4 text-sm text-muted-foreground">No answers counted yet: quizzes finished from Dec 21 on send them.</p>;
  }
  const byStep = (Object.keys(QUIZ_ANSWER_CHOICES) as QuizAnswerStep[]).map((step) => {
    const rows = (QUIZ_ANSWER_CHOICES[step] as readonly string[]).map((choice) => ({
      choice,
      count: answers.find((a) => a.step === step && a.choice === choice)?.count ?? 0,
    }));
    const asked = step === "statement" ? null : rows.reduce((s, r) => s + r.count, 0);
    return { step, rows, asked };
  });
  const answered = byStep[0]!.asked ?? total;
  return (
    <div className="mt-6">
      <h3 className="font-heading text-lg font-bold">Answers chosen</h3>{" "}
      <p className="mt-1 text-sm text-muted-foreground">{`${formatInt(answered)} finished quizzes sent their answers. Each answer is counted on its own.`}</p>{" "}
      <div className="mt-3 grid grid-cols-1 gap-6 md:grid-cols-2 [&>*]:min-w-0">
        {byStep.map(({ step, rows }) => (
          <table key={step} className="w-full border-collapse text-left text-sm">
            <caption className="pb-1 text-left font-semibold">{`${STEP_LABEL[step]} `}</caption>
            <tbody>
              {rows.map((r) => (
                <tr key={r.choice} className="border-b border-border/40">
                  <th scope="row" className="py-1.5 pr-3 font-normal">
                    {`${CHOICE_LABEL[r.choice] ?? r.choice} `}
                  </th>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{`${formatInt(r.count)} `}</td>
                  <td className="py-1.5 text-right tabular-nums text-muted-foreground">
                    {`${answered ? Math.round((r.count / answered) * 100) : 0}% `}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    </div>
  );
}

const SCREEN_LABEL: Record<QuizLeftScreen, string> = {
  sponsor: "Who would sponsor them",
  job: "What the job requires",
  qualification: "What they hold",
  statements: "The statements",
};

/**
 * Where quizzes were left before the result, after the visitor picked an answer (convex/quizResults.ts recordLeft),
 * screen by screen in the quiz's order, beside the finished ones: the drop-off.
 */
function QuizLeft({ answers, finished }: { answers: { step: string; choice: string; count: number }[]; finished: number }) {
  const rows = QUIZ_LEFT_SCREENS.map((screen) => ({
    screen,
    count: answers.find((a) => a.step === QUIZ_LEFT_STEP && a.choice === screen)?.count ?? 0,
  }));
  const left = rows.reduce((s, r) => s + r.count, 0);
  if (left === 0) {
    return <p className="mt-6 text-sm text-muted-foreground">No quiz left before its result yet: counted from Dec 21 on.</p>;
  }
  const started = left + finished;
  return (
    <div className="mt-6">
      <h3 className="font-heading text-lg font-bold">Where people stopped</h3>{" "}
      <p className="mt-1 text-sm text-muted-foreground">
        {`${formatInt(started)} people answered at least one question: ${formatInt(finished)} finished, ${formatInt(left)} left on the screen below.`}
      </p>{" "}
      <table className="mt-3 w-full max-w-xl border-collapse text-left text-sm">
        <caption className="sr-only">Quizzes left before the result, by the screen left on</caption>
        <tbody>
          {rows.map((r) => (
            <tr key={r.screen} className="border-b border-border/40">
              <th scope="row" className="py-1.5 pr-3 font-normal">
                {`${SCREEN_LABEL[r.screen]} `}
              </th>
              <td className="py-1.5 pr-3 text-right tabular-nums">{`${formatInt(r.count)} `}</td>
              <td className="py-1.5 text-right tabular-nums text-muted-foreground">{`${Math.round((r.count / started) * 100)}% `}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
