"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import { caseTitle } from "@convex/lib/caseLabel";
import { expectedStage } from "@convex/lib/expectedStage";
import { shortDate } from "@convex/lib/months";
import { CaseWho, hasWho } from "@/components/cases/CaseWho";
import { ChartTips } from "@/components/data/ChartTips";
import { ExpectedSign, stageFill } from "@/components/data/ExpectedSign";
import { useHomeFigures } from "@/components/greenCard/HomeFiguresProvider";
import { KeepWhole } from "@/components/ui/keep-whole";
import { useStepFiguresFor } from "@/hooks/useStepFigures";
import { useVisaCurrent } from "@/hooks/useVisaCurrent";
import { needsStepFigures, type RoadWindow } from "@/lib/caseRoadView";
import { whenWords } from "@/lib/greenCard/whenWords";
import { decisionsAhead, decisionsAnswer, decisionScale, type DecisionAhead, type DecisionScale } from "@/lib/cases/decisionsAhead";
import { useAuthContext } from "@/lib/contexts/AuthContext";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";

/** The decisions shown before "Show all". */
const SHOWN = 5;

type WaitingCase = NonNullable<ReturnType<typeof useQuery<typeof api.dashboard.getWaitingCases>>>[number];

const day = (iso: string): string => shortDate(iso) ?? iso;

/** The day a window marks: the estimate's likeliest, or the only day of one that names a single day (USCIS's posted time). */
const markedDay = (w: RoadWindow): string | null => w.likely ?? (w.from === w.to ? w.to : null);

/** A case's likely days on the list's one scale: the span shaded by how near it is, its marked day in ink, today in lime. */
function DaysBar({ w, scale, today, tip }: { w: RoadWindow; scale: DecisionScale; today: string; tip: string }) {
  const from = scale.at(w.from);
  const to = scale.at(w.to);
  const marked = markedDay(w);
  return (
    <span aria-hidden="true" data-tip={tip} className="relative block h-5 bg-tint">
      {scale.ticks.map((t) => (
        <span key={t.at} className="absolute inset-y-0 w-px bg-foreground/25" style={{ left: `${t.at}%` }} />
      ))}
      {w.from < w.to ? (
        <span
          className="absolute inset-y-0.5 border-x-2 border-data-warn-ink"
          style={{ background: stageFill(expectedStage(w, today)), left: `${Math.min(from, 98.5)}%`, width: `${Math.max(1.5, to - from)}%` }}
        />
      ) : null}
      {marked ? <span className="absolute inset-y-0 w-1 -translate-x-1/2 bg-foreground" style={{ left: `${scale.at(marked)}%` }} /> : null}
      <span className="absolute -inset-y-1 w-1 -translate-x-1/2 bg-primary" style={{ left: `${scale.at(today)}%` }} />
    </span>
  );
}

const ROW = "grid grid-cols-1 gap-x-6 gap-y-2 [&>*]:min-w-0 md:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,7fr)] md:items-center";

function DecisionRow({ d, scale, today }: { d: DecisionAhead<WaitingCase>; scale: DecisionScale; today: string }) {
  const { c, w } = d;
  const title = c.ownTitle ?? caseTitle(c);
  // The span under the day, unless the line above it already ends in it.
  const said = (iso: string) => (w ? whenWords(w, iso, day) : day(iso));
  const range = !w || w.from === w.to ? null : w.from <= today ? `By ${said(w.to)}` : `${said(w.from)} to ${said(w.to)}`;
  const span = range && !d.when.endsWith(range.replace(/^By/, "by")) ? range : null;
  return (
    <li>
      <Link
        href={`/cases/${c._id}`}
        data-testid="decision-ahead"
        className={cn(ROW, "group px-3 py-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring")}
      >
        <span>
          <span className="block truncate font-semibold group-hover:text-primary-text" data-private>
            {title}
          </span>{" "}
          {hasWho(c) ? (
            <span className="block truncate text-sm text-muted-foreground">
              <CaseWho c={c} />
            </span>
          ) : null}
        </span>{" "}
        <span className="text-sm">
          <span className="block text-muted-foreground">
            <KeepWhole>{d.what}</KeepWhole>
          </span>{" "}
          <span className="block text-base font-semibold">{d.when}</span>{" "}
          {span ? <span className="block text-muted-foreground">{span}</span> : null}
        </span>{" "}
        <span className="space-y-2">
          <ExpectedSign w={w} stage={d.stage} today={today} />{" "}
          {w ? <DaysBar w={w} scale={scale} today={today} tip={[d.what, d.when, span].filter(Boolean).join("\n")} /> : null}
        </span>
      </Link>{" "}
    </li>
  );
}

/** What the bar's three marks are, in words. */
function Key({ span, mark }: { span: boolean; mark: string | null }) {
  return (
    <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className="inline-flex items-center gap-2">
        <span aria-hidden="true" className="h-4 w-1 bg-primary" /> Today
      </span>{" "}
      {span ? (
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="h-4 w-5 border-x-2 border-data-warn-ink bg-[var(--chart-yellow)]" /> Likely days
        </span>
      ) : null}{" "}
      {mark ? (
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="h-4 w-1 bg-foreground" /> {mark}
        </span>
      ) : null}
    </span>
  );
}

/**
 * The cases waiting on DOL or USCIS with the days each decision is likely, soonest first, on one scale of months: which
 * client hears next, read at a glance. The days are the ones each case's own page gives (decisionsAhead). Nothing until
 * a case has one.
 */
export function DecisionsAhead(): ReactNode {
  const { isSigningOut } = useAuthContext();
  const rows = useQuery(api.dashboard.getWaitingCases, isSigningOut ? "skip" : undefined);
  return rows && rows.length > 0 ? <DecisionsList rows={rows} /> : null;
}

function DecisionsList({ rows }: { rows: readonly WaitingCase[] }): ReactNode {
  const corpus = useHomeFigures()?.corpus ?? null;
  const today = readerToday();
  const [all, setAll] = useState(false);
  const withVisa = useVisaCurrent(rows);
  const figuresOf = useStepFiguresFor(rows.filter((c) => needsStepFigures(c)));
  const list = decisionsAhead(rows.map((c) => withVisa(c)), corpus, figuresOf, today);
  const unread = corpus === null && rows.some((c) => c.atDol);
  if (list.length === 0 && !unread) return null;
  const shown = all ? list : list.slice(0, SHOWN);
  const windows = shown.flatMap((d) => d.w ?? []);
  const scale = decisionScale(windows, today);
  const has = (agency: DecisionAhead<unknown>["agency"]) => shown.some((d) => d.agency === agency);
  const read = corpus?.sweepFinishedOn ?? null;
  return (
    <section aria-labelledby="decisions-title" data-tour="decisions-ahead">
      <h2 id="decisions-title" className={SECTION_TITLE}>
        Decisions coming{list.length > 0 ? <span className="ml-2 font-sans text-base font-normal text-muted-foreground">{list.length}</span> : null}
      </h2>{" "}
      {unread ? <p className="mt-2 text-base">DOL&rsquo;s figures couldn&rsquo;t be loaded just now. Reload the page to try again.</p> : null}{" "}
      {list.length > 0 ? (
        <>
          <p className="mt-1 text-base">
            <KeepWhole>{decisionsAnswer(list)}</KeepWhole>
          </p>{" "}
          <ChartTips label="When each decision is likely" className="mt-4 border-2 border-border bg-card">
            <div aria-hidden="true" className={cn(ROW, "border-b-2 border-border px-3 pb-1.5 pt-2", windows.length === 0 && "hidden")}>
              <span className="hidden text-sm text-muted-foreground md:block">Case</span>{" "}
              <span className="hidden text-sm text-muted-foreground md:block">Decision</span>{" "}
              <span className="relative block h-5 font-mono text-sm text-muted-foreground">
                {scale.ticks.map((t) =>
                  t.at > 88 ? null : (
                    <span key={t.at} className="absolute whitespace-nowrap" style={{ left: `${t.at}%` }}>
                      {t.label}
                    </span>
                  ),
                )}
              </span>
            </div>{" "}
            <ul className="divide-y divide-border">
              {shown.map((d) => (
                <DecisionRow key={d.c._id} d={d} scale={scale} today={today} />
              ))}
            </ul>
          </ChartTips>{" "}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm text-muted-foreground">
            {windows.length > 0 ? <Key span={windows.some((w) => w.from < w.to)} mark={windows.some((w) => w.likely) ? "Likeliest day" : windows.some(markedDay) ? "Likely day" : null} /> : null}{" "}
            {list.length > SHOWN ? (
              <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="link inline-flex min-h-11 items-center text-base font-semibold">
                {all ? `Show the first ${SHOWN}` : `Show all ${list.length} decisions`}
              </button>
            ) : null}
          </div>{" "}
          <p className="mt-2 text-sm text-muted-foreground">
            {has("DOL") ? `DOL's are our estimates from its case records${read ? ` as of ${day(read)}` : ""}. ` : ""}
            {has("USCIS") ? "USCIS's are from its posted times and people's reports. " : ""}
            None is a set day.
          </p>
        </>
      ) : null}
    </section>
  );
}
