"use client";

import type { ReactNode } from "react";

import { StepBeside } from "@/components/timeline/StepBeside";
import { Button } from "@/components/ui/button";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { FILING_WINDOW_WAIT_DAYS, getFirstRecruitmentDate, getLastRecruitmentDate, recruitmentDaysOf, recruitmentStanding, type RecruitmentPart } from "@/lib/perm";
import { useStepPeers } from "@/hooks/useStepPeers";
import { partDays, recruitmentAnswer, stillNeeded } from "@/lib/recruitment/answer";
import { GUIDE_PAGES, guidePage, WAGE_PAGE, type GuidePage, type GuidePageKey } from "@/lib/recruitment/guide";
import { andList } from "@/lib/describe";
import { compareStep, type PeerCase } from "@/lib/stepPeers";
import { daysBetween, easternDay } from "@/lib/time";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { shortDate } from "@convex/lib/months";

import { SameMonthLine } from "../recruitment/SameMonthLine";
import { RecruitmentAnswerText } from "./RecruitmentAnswerText";

const WAGE = guidePage(WAGE_PAGE)!;
const pageFor = (part: RecruitmentPart): GuidePage => GUIDE_PAGES.find((p) => p.part === part.key)!;

/** The narrowest a bar is drawn, so one day still shows on a phone. */
const MIN_BAR_PERCENT = 1.5;

interface Span {
  name: string;
  from: string;
  to: string;
  said: string;
  color: string;
}

/** Every step on one scale of time, from the first day of recruitment to the last day to file, with today marked. */
function OneLineOfTime({ spans, today }: { spans: readonly Span[]; today: string }) {
  const first = spans.map((s) => s.from).sort()[0]!;
  const last = spans.map((s) => s.to).sort().at(-1)!;
  const total = Math.max(1, daysBetween(first, last) + 1);
  const at = (day: string) => (daysBetween(first, day) / total) * 100;
  const now = today >= first && today <= last ? at(today) : null;
  return (
    <div>
      {now !== null ? (
        <p className="flex items-center gap-2 text-sm font-semibold">
          <span aria-hidden="true" className="h-4 w-1 bg-primary ring-2 ring-foreground" /> Today, {shortDate(today)}
        </p>
      ) : null}
      <ol className="mt-3 space-y-3">
        {spans.map((s) => (
          <li key={s.name}>
            <p className="flex flex-wrap justify-between gap-x-3 text-base">
              <span className="font-semibold">{s.name}</span> <span className="text-muted-foreground">{s.said}</span>
            </p>
            <div aria-hidden="true" className="relative mt-1 h-4 border-2 border-foreground bg-muted">
              <span
                className="absolute inset-y-0"
                style={{ left: `${at(s.from)}%`, width: `${Math.max(MIN_BAR_PERCENT, at(addDaysToISO(s.to, 1)) - at(s.from))}%`, background: s.color }}
              />
              {now !== null ? <span className="absolute -inset-y-1 w-1 -translate-x-1/2 bg-primary ring-1 ring-foreground" style={{ left: `${now}%` }} /> : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Mend({ children, page, onOpen }: { children: ReactNode; page: GuidePage; onOpen: (key: GuidePageKey) => void }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-2 border-border p-3 text-base">
      <span className="min-w-0">{children}</span>{" "}
      <Button type="button" variant="outline" onClick={() => onOpen(page.key)}>
        {`Open ${page.title}`}
      </Button>
    </li>
  );
}

/** How long the same recruitment took others to filing, with this case's own day among them. */
function BesideOthers({ values, began, today }: { values: Readonly<Record<string, unknown>>; began: string | undefined; today: string }) {
  const peers = useStepPeers(Boolean(began), values.caseBasis);
  const c = compareStep("recruitment", values.eta9089FilingDate ? "done" : "now", values as PeerCase, peers, null, today);
  return (
    <div className="space-y-3">
      {c ? (
        <>
          <h3 className="font-heading text-lg font-bold">Beside other people&apos;s recruitment</h3> <StepBeside c={c} />
        </>
      ) : null}
      <SameMonthLine began={began} drawn={c !== null} />
    </div>
  );
}

/** The guide's last page: the first and last day to file, what's missing or out of order, and every step on one line. */
export function FilingDays({ values, onOpen }: { values: Readonly<Record<string, unknown>>; onOpen: (key: GuidePageKey) => void }) {
  const today = easternDay();
  const days = recruitmentDaysOf(values);
  const standing = recruitmentStanding(days, today);
  const { parts, opens, closes, noDayToFile } = standing;
  // The wait runs from the last step that holds it: one extra step may still be up while it does.
  const waitAfter = getLastRecruitmentDate(days, days.isProfessionalOccupation);
  const missing = parts.filter((p) => stillNeeded(p, days).length > 0);
  const lastToEnd = noDayToFile ? [...parts].sort((a, b) => (b.to ?? "").localeCompare(a.to ?? ""))[0] : undefined;
  const spans: Span[] = [
    ...parts.flatMap((p) => (p.from || p.to ? [{ name: pageFor(p).title, from: (p.from ?? p.to)!, to: (p.to ?? p.from)!, said: partDays(p, days) ?? "", color: "var(--stage-recruitment)" }] : [])),
    ...(waitAfter && opens && !noDayToFile ? [{ name: `The ${FILING_WINDOW_WAIT_DAYS}-day wait`, from: addDaysToISO(waitAfter, 1), to: addDaysToISO(opens, -1), said: `Ends ${shortDate(addDaysToISO(opens, -1))}`, color: "var(--chart-yellow)" }] : []),
    ...(opens && closes && !noDayToFile ? [{ name: "Your PERM can be filed", from: opens, to: closes, said: `${shortDate(opens)} to ${shortDate(closes)}`, color: "var(--stage-eta9089)" }] : []),
  ].filter((s) => s.from <= s.to);
  return (
    <div className="space-y-6">
      <RecruitmentAnswerText answer={recruitmentAnswer(values, today)} />
      {missing.length > 0 || lastToEnd || !days.pwdDeterminationDate ? (
        <ul className="space-y-2">
          {lastToEnd ? (
            <Mend page={pageFor(lastToEnd)} onOpen={onOpen}>
              The last step to end is {pageFor(lastToEnd).title}, on {shortDate(lastToEnd.to)}.
            </Mend>
          ) : null}
          {missing.map((p) => (
            <Mend key={p.key} page={pageFor(p)} onOpen={onOpen}>
              Still to add: {andList(stillNeeded(p, days))}.
            </Mend>
          ))}
          {days.pwdDeterminationDate ? null : (
            <Mend page={WAGE} onOpen={onOpen}>
              Still to add: the day DOL set the wage.
            </Mend>
          )}
        </ul>
      ) : null}
      {spans.length > 0 ? <OneLineOfTime spans={spans} today={today} /> : null}
      <BesideOthers values={values} began={getFirstRecruitmentDate(days)} today={today} />
      <NewTabLink href="/perm-recruitment" className="min-h-11 text-base font-semibold">
        How long others took, and where they advertised
      </NewTabLink>
    </div>
  );
}
