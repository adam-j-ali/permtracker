import { certifiedShareOfOutcomes } from "@convex/lib/approval";
import { Fragment } from "react";

import Link from "next/link";
import { CaretDownIcon } from "@phosphor-icons/react/ssr";

import { ChartTips } from "@/components/data/ChartTips";
import { DailyDecisionsChart } from "@/components/tools/DailyDecisionsChart";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import type { DailyDecisions } from "@/lib/db/publicData";
import { formatInt } from "@/lib/format";
import type { FormStages } from "@/lib/seasonalBoard";
import { SEASONAL_FORMS } from "@/lib/seasonalForms";
import { SEASONAL_STATUSES } from "@/lib/statusDictionary";
import { prettyStatus } from "@/lib/statusTone";
import { longDate } from "@convex/lib/months";
import { formatWholeShare } from "@convex/lib/format";
import { certifiedShareOfOutcomes } from "@convex/lib/approval";

/** DOL's status words as the glossary prints them ("Notice of deficiency issued"). */
const STAGE_LABEL: ReadonlyMap<string, string> = new Map(SEASONAL_STATUSES.map((s) => [s.status, s.label]));

/**
 * The seasonal and CNMI work board's forms and DOL's decisions (/seasonal-cases#forms), for the program picked: each
 * of DOL's forms with how many our check holds and how many still wait, what DOL decided week by week in its published
 * files with each visa's outcomes, which numbers the search box takes, and where the figures come from. The page's
 * figures from before the board, kept whole. Server component.
 */

/** The forms in the order a reader meets them: farm work and its job order, other seasonal work and its wage, then CW-1. */
export const FORM_ORDER = ["H-300", "JO-A-300", "H-400", "P-400", "C-500", "P-500"] as const;

export interface VisaOutcomes {
  visa: string;
  total: number;
  certified: number;
  denied: number;
  withdrawn: number;
}

export interface SeasonalFormsProps {
  /** The forms shown, in FORM_ORDER, each with the filings our check holds and those still waiting. */
  forms: readonly { prefix: string; n: number; pending: number; stages?: FormStages | null }[];
  /** Every filing our check holds, all forms of all three visas: what a form's bar is a share of. */
  total: number;
  /** The first filing day a stage counts from ("2024-10-01"). */
  since: string;
  /** DOL's decisions per day in its files, the visas picked summed. */
  decided: readonly DailyDecisions[];
  /** Each visa's outcomes over its files. */
  perVisa: readonly VisaOutcomes[];
  /** What each visa's file holds: the rows and the day it's decided through. */
  published: readonly { visa: string; rows: number; latestDecision: string | null }[];
}

const pct = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : 0);

/** "H-2A, H-2B and CW-1 together", or one visa alone. */
const visaWords = (names: readonly string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)} together` : (names[0] ?? "");

export function SeasonalFormsSection({ forms, total, since, decided, perVisa, published }: SeasonalFormsProps) {
  const shown = forms.filter((f) => SEASONAL_FORMS[f.prefix]);
  return (
    <section id="forms" aria-labelledby="forms-h" className="mt-12 scroll-mt-24">
      <h2 id="forms-h" className="font-heading text-3xl font-bold leading-tight sm:text-4xl">
        Form by form, and what DOL decides
      </h2>{" "}
      {shown.length && total > 0 ? (
        <section aria-label="DOL's filings, form by form" className="mt-6">
          <ChartTips label="Each form's share of the filings DOL has confirmed">
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
              {shown.map(({ prefix: p, n, pending, stages }) => {
                const f = SEASONAL_FORMS[p]!;
                const share = pct(n, total);
                return (
                  <Fragment key={p}>
                  {" "}
                  <li className="bg-sage p-4 border-2 shadow-hard border-border">
                    <p className="font-mono text-sm font-bold">
                      {p}- <span className="text-muted-foreground">{f.form}</span>
                    </p>{" "}
                    <p className="mt-1 font-heading text-lg font-bold">{keepWhole(f.label)}</p>{" "}
                    <p className="mt-2 font-heading text-3xl font-bold">{formatInt(n)}</p>{" "}
                    <p className="text-sm text-muted-foreground">{formatInt(pending)} still waiting</p>{" "}
                    {/* Drawn to measure: the bar is this form's share of every filing held. */}
                    <div
                      className="mt-3 h-2 w-full bg-background"
                      aria-hidden="true"
                      data-tip={`${p}- ${f.label}\n${formatWholeShare(total > 0 ? n / total : 0)} of the ${formatInt(total)} filings held\n${formatInt(n)} filings, ${formatInt(pending)} still waiting`}
                    >
                      <div className="h-2 bg-primary" style={{ width: `${share}%` }} />
                    </div>{" "}
                    {stages && stages.stages.length > 0 ? (
                      <dl className="mt-3 divide-y divide-border border-t border-border text-sm" aria-label={`${p} filings waiting, by stage`}>
                        {stages.stages.map((s) => (
                          <Fragment key={s.status}>
                          {" "}
                          <div className="flex justify-between gap-3 py-1.5">
                            <dt>{STAGE_LABEL.get(s.status) ?? prettyStatus(s.status)}</dt>{" "}
                            <dd className="font-bold tabular-nums">{formatInt(s.n)}</dd>
                          </div>
                          </Fragment>
                        ))}{" "}
                        {stages.older > 0 ? (
                          <div className="flex justify-between gap-3 py-1.5 text-muted-foreground">
                            <dt>Still open, filed before {longDate(since) ?? since}</dt>{" "}
                            <dd className="tabular-nums">{formatInt(stages.older)}</dd>
                          </div>
                        ) : null}
                      </dl>
                    ) : null}
                  </li>
                  </Fragment>
                );
              })}
            </ul>
          </ChartTips>
        </section>
      ) : null}{" "}

      {decided.length > 0 ? (
        <section aria-labelledby="seasonal-decided" className="mt-10">
          <h3 id="seasonal-decided" className="font-heading text-2xl font-bold">
            What DOL decides, week by week
          </h3>{" "}
          <p className="mt-1 text-sm text-muted-foreground">
            {keepWhole(`${visaWords(perVisa.map((v) => v.visa))}, by DOL's own decision date in its published files,`)}{" "}
            {longDate(decided[0]!.date) ?? decided[0]!.date} to {longDate(decided.at(-1)!.date) ?? decided.at(-1)!.date}.
            {/* Measured Oct 7 2026: no H-2A, H-2B or CW-1 decision from Oct 1 to Oct 30, 2025, the
                weeks DOL's own notice says OFLC stopped all processing for the shutdown. */}
            {decided.some((d) => d.date.startsWith("2025-10")) ? " The drop in October 2025 is the government shutdown, when DOL stopped processing." : null}
          </p>{" "}
          <DailyDecisionsChart points={[...decided]} className="mt-4" />{" "}
          <ChartTips label="How each visa's decisions came out">
            <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3 [&>*]:min-w-0">
              {perVisa.map((v) => {
                const parts = [
                  { key: "certified", n: v.certified, word: "certified", cls: "bg-chart-green" },
                  { key: "denied", n: v.denied, word: "denied or rejected", cls: "bg-chart-red" },
                  { key: "withdrawn", n: v.withdrawn, word: "withdrawn", cls: "bg-chart-purple" },
                ];
                return (
                  <li key={v.visa} className="bg-sage p-4 border-2 border-border">
                    <p className="font-heading text-lg font-bold">{keepWhole(v.visa)}</p>{" "}
                    <p className="mt-1 font-heading text-3xl font-bold tabular-nums">{formatWholeShare(certifiedShareOfOutcomes(v.certified, v.total) ?? 0)}</p>{" "}
                    <p className="text-sm text-muted-foreground">certified, of {formatInt(v.total)} decided</p>{" "}
                    {/* Drawn to measure: each segment is that outcome's share of the visa's decisions. */}
                    <div className="mt-3 flex h-3 w-full overflow-hidden border border-input" aria-hidden="true">
                      {parts.map((part) =>
                        part.n > 0 ? (
                          <div
                            key={part.key}
                            className={part.cls}
                            style={{ width: `${(part.n / v.total) * 100}%` }}
                            data-tip={`${v.visa}: ${formatInt(part.n)} ${part.word}\n${formatWholeShare(v.total > 0 ? part.n / v.total : 0)} of ${formatInt(v.total)} decided`}
                          />
                        ) : null,
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </ChartTips>
        </section>
      ) : null}{" "}

      {/* Which numbers the box at the top takes, and where each status is explained; where the figures come from
          folds under one line. */}
      <div className="mt-8 max-w-3xl">
        <p className="text-base leading-relaxed text-soft">
          The box at the top takes any H-300, JO-A-300, H-400, P-400, C-500 or P-500 number. What each status means,
          and when DOL decides:{" "}
          <Link href="/guides/h2a-case-status-and-timing" className="link">
            <KeepWhole>{"H-2A"}</KeepWhole>
          </Link>{" "}
          and{" "}
          <Link href="/guides/h2b-and-cw1-case-status-and-timing" className="link">
            <KeepWhole>{"H-2B and CW-1"}</KeepWhole>
          </Link>
          .
        </p>{" "}
        <details className="group mt-4 bg-sage">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 px-4 font-heading text-base font-bold [&::-webkit-details-marker]:hidden">
            Where these figures come from{" "}
            <CaretDownIcon aria-hidden="true" weight="bold" className="size-5 shrink-0 group-open:rotate-180 transition-transform duration-200 motion-reduce:transition-none" />
          </summary>
          <div className="border-t-2 border-border p-4">
            <p className="text-base leading-relaxed text-soft">
              <KeepWhole>
                {"Every status comes from DOL's case system, pending ones included. The wage, the workers and the " +
                  "worksite come from DOL's quarterly H-2A, H-2B and CW-1 files once a case is decided. For an " +
                  "application DOL has accepted but not yet decided, they come from its SeasonalJobs feed."}
              </KeepWhole>
            </p>{" "}
            {published.length > 0 ? (
              <ul className="mt-3 space-y-1 text-sm text-soft">
                {published.map((pub) => (
                  <li key={pub.visa}>
                    <span className="font-bold">{keepWhole(pub.visa)}:</span> {formatInt(pub.rows)} decided cases in DOL&apos;s file
                    {pub.latestDecision ? `, decided through ${longDate(pub.latestDecision) ?? pub.latestDecision}` : ""}.
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </details>
      </div>
    </section>
  );
}
