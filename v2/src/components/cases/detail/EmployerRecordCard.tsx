"use client";

/**
 * The employer's own record on an H-1B or H-2 case page (/api/case-employer, src/lib/caseEmployerRecord.ts): its H-1B
 * LCAs by fiscal year with the share certified, or its H-2A, H-2B and CW-1 line, from the readers its public employer
 * page uses, with a link to that page. Nothing shows while it's read or when the case's employer has no page by that
 * name; a read that fails says so.
 */

import { useEffect, useState } from "react";
import Link from "next/link";

import { OfferStrip } from "@/components/data/OfferStrip";
import { keepWhole } from "@/components/ui/keep-whole";
import { ScrollBox } from "@/components/ui/scroll-box";
import type { CaseEmployerAnswer, CaseEmployerRecord, CaseJobOrder, CaseWages, LcaRecord, SeasonalRecord } from "@/lib/caseEmployerRecord";
import { formatApprovalRate, formatDollars, formatInt } from "@/lib/format";
import { ordinal } from "@/lib/firmRanks";
import type { CaseType } from "@/lib/perm";
import { stateName } from "@/lib/usStateNames";
import { cn } from "@/lib/utils";
import { fySpan } from "@/lib/permEras";

const UNREADABLE = "The employer's records couldn't be read just now.";
const RECENT_LABEL = "H-1B LCAs in the newest fiscal years";

function useCaseEmployerRecord(caseId: string): CaseEmployerAnswer | undefined {
  const [answer, setAnswer] = useState<CaseEmployerAnswer | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setAnswer(undefined);
    fetch(`/api/case-employer?case=${encodeURIComponent(caseId)}`, { headers: { Accept: "application/json" } })
      .then(async (r) => {
        const body = (await r.json().catch(() => null)) as CaseEmployerAnswer | null;
        if (!live) return;
        setAnswer(r.ok && body?.ok ? body : { ok: false, message: UNREADABLE });
      })
      .catch(() => {
        if (live) setAnswer({ ok: false, message: UNREADABLE });
      });
    return () => {
      live = false;
    };
  }, [caseId]);
  return answer;
}

/** The status colour code: certified green, denied red, withdrawn purple, each named beside its square. */
const OUTCOMES = [
  { key: "certified", label: "Certified", square: "bg-data-good" },
  { key: "denied", label: "Denied", square: "bg-data-bad" },
  { key: "withdrawn", label: "Withdrawn", square: "bg-data-purple-ink" },
] as const;

function LcaPart({ lca }: { lca: LcaRecord }) {
  const total = lca.certified + lca.denied + lca.withdrawn;
  const share = lca.certifiedShare === null ? "" : `, ${formatApprovalRate(lca.certifiedShare)} of those DOL decided certified`;
  return (
    <>
      <p className="mt-2 text-sm">
        {keepWhole(`${formatInt(total)} H-1B ${total === 1 ? "LCA" : "LCAs"} (${fySpan(lca.fromFy, lca.toFy)})${share}.`)}
      </p>{" "}
      {/* Four short columns fit a phone; the box scrolls sideways when a large font makes them wider. */}
      <ScrollBox label={RECENT_LABEL} className="mt-3">
        <table className="w-full text-sm tabular-nums">
          <caption className="sr-only">{keepWhole(RECENT_LABEL)}</caption>
          <thead>
            <tr className="border-b-2 border-border text-left">
              <th scope="col" className="py-1.5 pr-2 font-semibold">
                Fiscal year{" "}
              </th>
              {OUTCOMES.map((o) => (
                <th key={o.key} scope="col" className="py-1.5 pl-2 text-right font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden="true" className={cn("size-2.5 shrink-0", o.square)} />
                    {o.label}
                  </span>{" "}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lca.recent.map((y) => (
              <tr key={y.fy} className="border-b border-border/60">
                <th scope="row" className="py-1.5 pr-2 text-left font-normal">
                  FY{y.fy}{" "}
                </th>
                {OUTCOMES.map((o) => (
                  <td key={o.key} className="py-1.5 pl-2 text-right">
                    {formatInt(y[o.key])}{" "}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>{" "}
      <p className="mt-2 text-sm text-soft">
        {keepWhole("From DOL's H-1B disclosure files. Fiscal years run October to September, and the newest is partial.")}
      </p>
    </>
  );
}

function SeasonalPart({ seasonal }: { seasonal: SeasonalRecord }) {
  const figures: { label: string; value: string }[] = [
    { label: "Applications DOL published", value: formatInt(seasonal.applications) },
    { label: "Still open at DOL", value: seasonal.pending === null ? "no live read" : formatInt(seasonal.pending) },
  ];
  if (seasonal.workersCertified !== null) figures.push({ label: "Workers certified", value: formatInt(seasonal.workersCertified) });
  if (seasonal.medianHourlyWage !== null) figures.push({ label: "Median wage offered", value: `$${seasonal.medianHourlyWage.toFixed(2)} an hour` });
  return (
    <>
      <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 [&>*]:min-w-0 sm:grid-cols-2">
        {figures.map((f) => (
          <div key={f.label} className="flex items-baseline justify-between gap-3 border-b border-border/60 py-1.5">
            <dt className="text-sm">{f.label}</dt>{" "}
            <dd className="font-heading text-base font-bold tabular-nums">{f.value}</dd>
          </div>
        ))}
      </dl>{" "}
      <p className="mt-2 text-sm text-soft">
        {keepWhole("H-2A, H-2B and CW-1 applications together, from DOL's seasonal disclosure files and its live case status.")}
      </p>
    </>
  );
}

const NONE: Record<Exclude<CaseType, "green-card">, string> = {
  h1b: "DOL's files hold no H-1B LCAs under this name.",
  h2a: "DOL's files hold no H-2A, H-2B or CW-1 applications under this name.",
  h2b: "DOL's files hold no H-2A, H-2B or CW-1 applications under this name.",
  cw1: "DOL's files hold no H-2A, H-2B or CW-1 applications under this name.",
};

function Body({ employer, kind }: { employer: CaseEmployerRecord; kind: Exclude<CaseType, "green-card"> }) {
  if (kind === "h1b" && employer.lca) return <LcaPart lca={employer.lca} />;
  if (kind !== "h1b" && employer.seasonal) return <SeasonalPart seasonal={employer.seasonal} />;
  return <p className="mt-2 text-sm">{keepWhole(NONE[kind])}</p>;
}

export function EmployerRecordCard({ caseId, kind }: { caseId: string; kind: Exclude<CaseType, "green-card"> }) {
  const answer = useCaseEmployerRecord(caseId);
  if (!answer) return null;
  return (
    <>
      {answer.ok && answer.match ? <JobOrderMatchCard match={answer.match} /> : null}{" "}
      {answer.ok && answer.wages ? <LcaWageCard wages={answer.wages} /> : null}{" "}
      {answer.ok && !answer.employer ? null : <EmployerRecordView answer={answer} kind={kind} />}
    </>
  );
}

/** An H-2A case's job order and the application DOL accepted on it, each with its status page. */
function JobOrderMatchCard({ match }: { match: CaseJobOrder }) {
  const link = (n: string) => (
    <Link className="link inline-flex min-h-11 items-center font-mono font-semibold" href={`/perm-case-status?case=${encodeURIComponent(n)}`} data-private>
      {n}
    </Link>
  );
  return (
    <section aria-labelledby="work-visa-job-order" className="object p-4 sm:p-6">
      <h2 id="work-visa-job-order" className="font-heading text-xl font-bold">
        The job order is matched to its application
      </h2>{" "}
      <dl className="mt-2 grid grid-cols-1 gap-x-6 [&>*]:min-w-0 sm:grid-cols-2">
        <div>
          <dt className="text-sm">Job order</dt> <dd>{link(match.jobOrder)}</dd>
        </div>{" "}
        <div>
          <dt className="text-sm">{keepWhole("H-2A application")}</dt> <dd>{link(match.application)}</dd>
        </div>
      </dl>{" "}
      <p className="mt-2 text-sm text-soft">{"From DOL's SeasonalJobs feed, which lists the applications it has accepted."}</p>
    </section>
  );
}

/** "at about the 40th percentile of", with the two ends in words. */
const placeWords = (p: number) => (p <= 0 ? "below nearly all of the" : p >= 100 ? "above nearly all of the" : `at about the ${ordinal(p)} percentile of`);

/** The wage on an H-1B case's LCA, placed among the certified LCAs for the same job. */
export function LcaWageCard({ wages }: { wages: CaseWages }) {
  const { placed, offered } = wages;
  const where = wages.state ? `in ${stateName(wages.state)}` : "across the country";
  return (
    <section aria-labelledby="work-visa-wage" className="object p-4 sm:p-6">
      <h2 id="work-visa-wage" className="font-heading text-xl font-bold">
        The wage beside others for this job
      </h2>{" "}
      <p className="mt-2 text-base" data-private>
        {keepWhole(`The LCA offers ${formatDollars(offered)} a year. That's ${placeWords(placed.percentile)} ${formatInt(placed.n)} certified LCAs for ${wages.title ?? wages.soc} ${where}.`)}
      </p>{" "}
      <div data-private>
        <OfferStrip placed={placed} offer={offered} name="This LCA" />
      </div>{" "}
      <p className="mt-2 text-sm text-soft">{"From DOL's LCA files, every fiscal year we hold together, so older and lower wages count too."}</p>{" "}
      <p className="mt-2">
        <Link className="link inline-flex min-h-11 items-center font-semibold" href={`/tools/compare-my-offer?soc=${wages.soc}`}>
          Compare another offer
        </Link>
      </p>
    </section>
  );
}

/** The card's drawing, given the route's answer (pure, so it can be shown apart). */
export function EmployerRecordView({ answer, kind }: { answer: CaseEmployerAnswer; kind: Exclude<CaseType, "green-card"> }) {
  return (
    <section aria-labelledby="work-visa-employer" className="object p-4 sm:p-6">
      <h2 id="work-visa-employer" className="font-heading text-xl font-bold">
        The employer in DOL&apos;s files
      </h2>{" "}
      {answer.ok && answer.employer ? (
        <>
          <Body employer={answer.employer} kind={kind} />{" "}
          <p className="mt-3">
            <Link className="link inline-flex min-h-11 items-center font-semibold" href={`/perm-employers/${answer.employer.slug}`} data-private>
              {`${answer.employer.name} on PERM Tracker`}
            </Link>
          </p>
        </>
      ) : (
        <p className="mt-2 text-sm text-data-warn-ink">{UNREADABLE}</p>
      )}
    </section>
  );
}
