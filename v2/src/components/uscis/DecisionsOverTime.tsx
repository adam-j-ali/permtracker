"use client";

import { useState } from "react";

import { RequestFailed } from "@/components/tools/RequestFailed";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ChoiceBox, TimeFrameBoxes } from "@/components/ui/time-frame";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { decisionsOver, decisionsReach, EVERY_FORM, monthlyWords, type FormDecisions } from "@/lib/decisionsOverTime";
import { formatInt } from "@/lib/format";
import { CASE_STATUS_MARK } from "@/lib/statusTone";
import { parseTimeFrame, timeFrameKey, timeFrameWords, type TimeFrame } from "@/lib/timeFrame";
import { formatShareOf } from "@convex/lib/format";
import { longDate } from "@convex/lib/months";

const STANDING: TimeFrame = { kind: "last", months: 3 };

/**
 * How many of a form's cases USCIS approved and denied over any time frame (src/lib/decisionsOverTime.ts): our count by
 * the day and USCIS's own by the month, each under its own name and never added together. The page draws its own form
 * over the last three months in its HTML; the address keeps a pick (`time`, and `of` for the form where one can be picked).
 */
export function DecisionsOverTime({ standing, forms }: { standing: FormDecisions; forms?: readonly string[] }) {
  const params = useUrlSearchParams();
  const pick = parseTimeFrame(params.get("time")) ?? STANDING;
  const wanted = params.get("of");
  const form = wanted && forms?.includes(wanted) ? wanted : standing.form;
  const got = usePublicQuery<FormDecisions>(form === standing.form ? "skip" : `/api/uscis-decision-counts?${new URLSearchParams({ form })}`);
  const held = form === standing.form ? standing : got.data;
  // The boxes keep the last form's reach while the next one loads, so they never leave the page.
  const [last, setLast] = useState(standing);
  if (held && held !== last) setLast(held);
  const reach = decisionsReach(held ?? last);
  if (!reach) return null;
  const name = form === EVERY_FORM ? "Every form" : form;

  return (
    <div className="max-w-3xl">
      <div role="group" aria-label="Pick the time frame" className="mb-5 flex flex-wrap items-end gap-3">
        {forms ? (
          <ChoiceBox label="Form" value={form} onChange={(f) => patchAddress({ of: f === standing.form ? null : f })}>
            {[EVERY_FORM, ...forms].map((f) => (
              <option key={f} value={f}>{`${f === EVERY_FORM ? "Every form" : f} `}</option>
            ))}
          </ChoiceBox>
        ) : null}{" "}
        <TimeFrameBoxes
          value={pick}
          onChange={(next) => patchAddress({ time: timeFrameKey(next) === timeFrameKey(STANDING) ? null : timeFrameKey(next) })}
          today={reach.today}
          earliest={reach.earliest}
        />
      </div>{" "}
      <div aria-live="polite">
        {held ? (
          <Answer held={held} pick={pick} name={name} />
        ) : got.failed ? (
          <RequestFailed what="That count" failure={got.failure} onRetry={got.retry} />
        ) : (
          <p className="min-h-48 text-base text-muted-foreground" role="status">
            <KeepWhole>{`Counting ${name}.`}</KeepWhole>
          </p>
        )}
      </div>
    </div>
  );
}

function Answer({ held, pick, name }: { held: FormDecisions; pick: TimeFrame; name: string }) {
  const got = decisionsOver(held, pick);
  const monthly = got?.monthly ? monthlyWords(got.monthly) : null;
  return (
    <>
      <h3 className="font-heading text-lg font-bold leading-snug">
        <KeepWhole>{`${name}, decided ${timeFrameWords(pick)}`}</KeepWhole>
      </h3>{" "}
      {got && (got.daily || got.monthly) ? (
        <div className="mt-3 grid grid-cols-1 gap-3 [&>*]:min-w-0 sm:grid-cols-[repeat(auto-fit,minmax(16rem,1fr))]">
          {got.daily ? (
            <Count when={daySpan(got.daily)} approved={got.daily.approved} denied={got.daily.denied} title="Our daily count">
              {`Online cases our sample saw decided${got.daily.filling ? ". The newest two days are still filling" : ""}.`}
            </Count>
          ) : null}{" "}
          {got.monthly && monthly ? (
            <Count when={monthly.when} approved={got.monthly.approved} denied={got.monthly.denied} title="USCIS's own report">
              {`Every case, paper included.${monthly.missing ? ` ${monthly.missing}` : ""}`}
            </Count>
          ) : null}
        </div>
      ) : (
        <p className="mt-3 text-base">No count covers that time. Pick a later one.</p>
      )}{" "}
      {got?.daily && got.monthly ? <p className="mt-3 text-sm leading-relaxed text-muted-foreground">These count different cases, so don&apos;t add them together.</p> : null}{" "}
      {got?.startsLater && held.days ? (
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          <KeepWhole>
            {`Our daily count starts ${longDate(held.days.from)}, and USCIS's monthly report ${held.form === EVERY_FORM ? "covers only some forms, so pick one to see earlier months" : `doesn't cover the ${held.form}`}.`}
          </KeepWhole>
        </p>
      ) : null}
    </>
  );
}

/** The days counted, first and last. */
function daySpan({ from, to }: { from: string; to: string }): string {
  return from === to ? `on ${longDate(from)}` : `from ${longDate(from)} to ${longDate(to)}`;
}

function Count({ title, when, approved, denied, children }: { title: string; when: string; approved: number; denied: number; children: React.ReactNode }) {
  const decided = approved + denied;
  return (
    <div className="border-2 border-border bg-card p-4">
      <h4 className="text-base font-bold">{title}</h4>{" "}
      <p className="text-sm text-soft">{when}</p>{" "}
      <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
        {([["Approved", approved, CASE_STATUS_MARK.good], ["Denied", denied, CASE_STATUS_MARK.bad]] as const).map(([word, n, mark]) => (
          <div key={word}>
            <dt className="flex items-center gap-2 text-sm font-semibold">
              <span aria-hidden="true" className={`inline-block size-3 border border-foreground ${mark}`} />
              {word}
            </dt>{" "}
            <dd className="m-0 font-heading text-2xl font-bold tabular-nums">{formatInt(n)}</dd>{" "}
          </div>
        ))}
      </dl>{" "}
      <p className="mt-2 text-sm leading-relaxed">
        {decided > 0 ? <b>{`${formatShareOf(approved, decided)} of decisions were approvals. `}</b> : null}
        {children}
      </p>
    </div>
  );
}
