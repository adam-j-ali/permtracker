"use client";

import { useState } from "react";

import { RequestFailed } from "@/components/tools/RequestFailed";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ChoiceBox, TimeFrameBoxes } from "@/components/ui/time-frame";
import { FormsBeside } from "@/components/uscis/FormsBeside";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { daySpan, decisionsOver, decisionsReach, EVERY_FORM, monthlyWords, startsLaterSentence, type FormDecisions } from "@/lib/decisionsOverTime";
import { formatInt } from "@/lib/format";
import { marginPoints, marginWords } from "@/lib/floors";
import { CASE_STATUS_MARK } from "@/lib/statusTone";
import { parseTimeFrame, timeFrameKey, timeFrameWords, type TimeFrame } from "@/lib/timeFrame";
import { COUNTED_CASES } from "@/lib/uscisMonthPace";
import { formatShareOf } from "@convex/lib/format";

const STANDING: TimeFrame = { kind: "last", months: 3 };

/**
 * How many of a form's cases USCIS approved and denied over any time frame (src/lib/decisionsOverTime.ts): our count by
 * the day and USCIS's own by the month, each under its own name and never added together. The page draws its own form
 * over the last three months in its HTML; the address keeps a pick (`time`, and `of` for the form where one can be
 * picked, `beside` for a second one read next to it, FormsBeside). A page whose other sections already read `time` names its own `param`, so one pick doesn't move both.
 */
export function DecisionsOverTime({
  standing,
  forms,
  others,
  param = "time",
  evidence,
}: {
  standing: FormDecisions;
  /** The forms this figure can be switched to; none on one form's own page. */
  forms?: readonly string[];
  /** The forms it can be read beside. */
  others?: readonly string[];
  param?: string;
  /** Each form's share asked for evidence, where our sample gives one (lib/rfeSample.ts). */
  evidence?: Readonly<Record<string, number>>;
}) {
  const params = useUrlSearchParams();
  const pick = parseTimeFrame(params.get(param)) ?? STANDING;
  const wanted = params.get("of");
  const form = wanted && forms?.includes(wanted) ? wanted : standing.form;
  const got = usePublicQuery<FormDecisions>(form === standing.form ? "skip" : `/api/uscis-decision-counts?${new URLSearchParams({ form })}`);
  const held = form === standing.form ? standing : got.data;
  const asked = params.get("beside");
  const second = asked && asked !== form && (asked === EVERY_FORM || others?.includes(asked)) ? asked : null;
  const next = usePublicQuery<FormDecisions>(second === null || second === standing.form ? "skip" : `/api/uscis-decision-counts?${new URLSearchParams({ form: second })}`);
  const two = second === standing.form ? standing : next.data;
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
        {others ? (
          <ChoiceBox label="Beside" value={second ?? ""} onChange={(f) => patchAddress({ beside: f || null })}>
            <option value="">Nothing </option>
            {[EVERY_FORM, ...others].filter((f) => f !== form).map((f) => (
              <option key={f} value={f}>{`${f === EVERY_FORM ? "Every form" : f} `}</option>
            ))}
          </ChoiceBox>
        ) : null}{" "}
        <TimeFrameBoxes
          value={pick}
          onChange={(next) => patchAddress({ [param]: timeFrameKey(next) === timeFrameKey(STANDING) ? null : timeFrameKey(next) })}
          today={reach.today}
          earliest={reach.earliest}
        />
      </div>{" "}
      <div aria-live="polite">
        {held && second !== null && two ? (
          <>
            <h3 className="font-heading text-lg font-bold leading-snug">
              <KeepWhole>{`${name} beside ${second === EVERY_FORM ? "every form" : `the ${second}`}, decided ${timeFrameWords(pick)}`}</KeepWhole>
            </h3>{" "}
            <FormsBeside a={held} b={two} pick={pick} evidence={evidence} />
          </>
        ) : held && second === null ? (
          <Answer held={held} pick={pick} name={name} />
        ) : got.failed || next.failed ? (
          <RequestFailed what="That count" failure={got.failed ? got.failure : next.failure} onRetry={got.failed ? got.retry : next.retry} />
        ) : (
          <p className="min-h-48 text-base text-muted-foreground" role="status">
            <KeepWhole>{`Counting ${held && second !== null ? (second === EVERY_FORM ? "every form" : second) : name}.`}</KeepWhole>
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
            <Count when={daySpan(got.daily)} approved={got.daily.approved} denied={got.daily.denied} title="Our daily count" sampled>
              {`From ${COUNTED_CASES}${got.daily.filling ? ". The newest days are still filling" : ""}.`}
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
            {startsLaterSentence(held.form, held.days.from)}
          </KeepWhole>
        </p>
      ) : null}
    </>
  );
}

/** One source's approvals and denials. A `sampled` one gives its share's margin; USCIS's report counts every case. */
function Count({ title, when, approved, denied, sampled, children }: { title: string; when: string; approved: number; denied: number; sampled?: boolean; children: React.ReactNode }) {
  const decided = approved + denied;
  const margin = sampled ? marginPoints(approved, decided) : null;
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
        {decided > 0 ? <b>{`${formatShareOf(approved, decided)} of decisions were approvals${margin === null ? "" : `, ${marginWords(margin)}`}. `}</b> : null}
        {children}
      </p>
    </div>
  );
}
