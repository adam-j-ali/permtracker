"use client";

import { Fragment, useId, useMemo, useState } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import {
  ArrowRightIcon,
  ArrowSquareOutIcon,
  CheckCircleIcon,
  InfoIcon,
  WarningCircleIcon,
  XCircleIcon,
} from "@phosphor-icons/react";

import {
  checkJobChange,
  JOB_CHANGE_LIMIT,
  JOB_CHANGE_RULES,
  RETENTION_DAYS,
  type JobChangeAnswer as Answer,
  type CaseStage,
  type ClockBand,
  type I485State,
  type JobChangeFinding,
  type JobChangeTone,
  type LeavingReason,
  type NewJob,
  type WorkStatus,
} from "@/lib/perm";
import { daysBetween, easternDay } from "@convex/lib/time";
import { longDate } from "@convex/lib/months";
import { keepWhole } from "@/components/ui/keep-whole";
import { ExampleLine } from "@/components/tools/ExampleLine";
import { cn } from "@/lib/utils";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * The job change and layoff check: a few answers about where the case stands, and what changing employers or losing
 * the job does to each part of it. The rules are `checkJobChange` (convex/lib/perm/calculators/jobChange.ts), with
 * every citation in `JOB_CHANGE_RULES`; this file only asks and shows.
 */

const PILL =
  "flex min-h-11 cursor-pointer items-center gap-2 border-2 border-foreground bg-card px-3 py-2 text-base has-[:checked]:bg-primary has-[:checked]:font-bold has-[:checked]:text-primary-foreground has-[:checked]:shadow-hard-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring";

const STAGES: Array<{ value: CaseStage; label: string }> = [
  { value: "none", label: "Nothing filed yet" },
  { value: "pwd", label: "Wage request filed or issued" },
  { value: "perm-filed", label: "PERM filed" },
  { value: "perm-certified", label: "PERM certified" },
  { value: "i140-pending", label: "I-140 filed, waiting" },
  { value: "i140-approved", label: "I-140 approved" },
  { value: "i140-denied", label: "I-140 denied" },
];
const BANDS: Array<{ value: ClockBand; label: string }> = [
  { value: "under-180", label: "Under 180 days ago" },
  { value: "180-plus", label: "180 days ago or more" },
];
const YES_NO: Array<{ value: Answer; label: string }> = [
  { value: "no", label: "No" },
  { value: "yes", label: "Yes" },
  { value: "unsure", label: "Not sure" },
];
const I485S: Array<{ value: I485State; label: string }> = [
  { value: "none", label: "No" },
  { value: "pending", label: "Yes, still pending" },
  { value: "denied", label: "Yes, and it was denied" },
];
const REASONS: Array<{ value: LeavingReason; label: string }> = [
  { value: "laid-off", label: "I'm laid off, or will be" },
  { value: "choice", label: "I'm choosing to move" },
];
const NEW_JOBS: Array<{ value: NewJob; label: string }> = [
  { value: "same-similar", label: "Same or similar work" },
  { value: "different", label: "Different work" },
  { value: "none-yet", label: "No new job yet" },
];

const TONE: Record<JobChangeTone, { edge: string; text: string; word: string; Icon: typeof CheckCircleIcon }> = {
  good: { edge: "border-data-good-ink", text: "text-data-good-ink", word: "Good news", Icon: CheckCircleIcon },
  warn: { edge: "border-data-warn", text: "text-data-warn-ink", word: "Watch this", Icon: WarningCircleIcon },
  bad: { edge: "border-data-bad-ink", text: "text-data-bad-ink", word: "A problem", Icon: XCircleIcon },
  info: { edge: "border-data-info-ink", text: "text-data-info-ink", word: "Note", Icon: InfoIcon },
};

/** The three things a person keeps or loses, as the picture lists them. */
const KEPT_PARTS: ReadonlyArray<JobChangeFinding["key"]> = ["priority-date", "i140", "perm"];

/** A part's word and colour, from the engine's tone. A PERM that stays behind is the reader's loss. */
function verdictOf({ key, tone }: JobChangeFinding) {
  if (tone === "good") return { word: "Kept", box: "bg-soft-good", Icon: CheckCircleIcon };
  if (tone === "bad") return { word: "Lost", box: "bg-soft-bad", Icon: XCircleIcon };
  if (tone === "info") return { word: "Nothing yet", box: "bg-tint", Icon: InfoIcon };
  return key === "perm"
    ? { word: "Stays behind", box: "bg-soft-bad", Icon: XCircleIcon }
    : { word: "At risk", box: "bg-soft-wait", Icon: WarningCircleIcon };
}

/** The case the picture shows before anyone answers: a layoff on H-1B with a long-approved I-140. */
const EXAMPLE = {
  stage: "i140-approved",
  i140Approved: { band: "180-plus" },
  withdrawn: "no",
  i485: "none",
  status: "h1b",
  reason: "laid-off",
  newJob: "none-yet",
} as const;

const I140_STAGES = new Set<CaseStage>(["i140-pending", "i140-approved", "i140-denied"]);

function Choice<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: Array<{ value: T; label: string }>;
  value: T | "";
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="font-heading text-lg font-bold">{keepWhole(legend)}</legend>{" "}
      <div className="mt-3 flex flex-wrap gap-2">
        {options.map((o) => (
          <Fragment key={o.value}>
            {" "}
            <label className={PILL}>
              <input
                type="radio"
                name={name}
                value={o.value}
                checked={value === o.value}
                onChange={() => onChange(o.value)}
                className="sr-only"
              />{" "}
              <span>{keepWhole(o.label)}</span>
            </label>
          </Fragment>
        ))}
      </div>
    </fieldset>
  );
}

function DateField({ id, label, hint, value, onChange }: { id: string; label: string; hint: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="mt-3 max-w-xs min-w-0">
      <label htmlFor={id} className="text-base font-bold">
        {keepWhole(label)}
      </label>{" "}
      <input
        id={id}
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={`${id}-hint`}
        className="mt-1 block h-11 w-full min-w-0 border-2 border-input bg-card px-3 text-base focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring"
      />{" "}
      <p id={`${id}-hint`} className="mt-1 text-sm text-muted-foreground">
        {hint}
      </p>
    </div>
  );
}

/** The side of 180 days a typed day falls on, so the picked option follows the date. */
function bandOf(day: string, today: string): ClockBand | null {
  const d = daysBetween(day, today);
  return Number.isFinite(d) ? (d >= RETENTION_DAYS ? "180-plus" : "under-180") : null;
}

function FindingRow({ f }: { f: JobChangeFinding }) {
  const t = TONE[f.tone];
  return (
    <li className={cn("border-l-4 bg-tint p-4 sm:p-5", t.edge)}>
      <p className="text-sm font-bold text-soft">{keepWhole(f.title)}</p>{" "}
      <h3 className="mt-1 flex items-start gap-2 font-heading text-xl font-bold leading-snug">
        <t.Icon weight="fill" className={cn("mt-0.5 size-6 shrink-0", t.text)} aria-hidden="true" />{" "}
        <span>
          <span className="sr-only">{t.word}: </span>
          {keepWhole(f.headline)}
        </span>
      </h3>{" "}
      <ul className="mt-2 space-y-1 text-base leading-relaxed text-soft">
        {f.detail.map((d) => (
          <Fragment key={d}>
            {" "}
            <li>{keepWhole(d)}</li>
          </Fragment>
        ))}
      </ul>{" "}
      <p className="mt-2 text-sm text-muted-foreground">
        <span>Rule: </span>
        {f.rules.map((id, i) => (
          <Fragment key={id}>
            {i > 0 ? "; " : null}
            <a href={JOB_CHANGE_RULES[id].url} target="_blank" rel="noopener noreferrer" className="link">
              {keepWhole(JOB_CHANGE_RULES[id].cite)}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </Fragment>
        ))}
      </p>
    </li>
  );
}

export function JobChangeCheck({ className }: { className?: string }) {
  const uid = useId();
  const [today] = useState(() => easternDay());
  // Nothing is picked on arrival: a verdict shown before anyone answered reads as theirs.
  const [stage, setStage] = useState<CaseStage | "">("");
  const [i140Band, setI140Band] = useState<ClockBand | "">("");
  const [i140On, setI140On] = useState("");
  const [withdrawn, setWithdrawn] = useState<Answer | "">("");
  const [withdrawnLate, setWithdrawnLate] = useState<Answer | "">("");
  const [i485, setI485] = useState<I485State | "">("");
  const [i485Band, setI485Band] = useState<ClockBand | "">("");
  const [i485On, setI485On] = useState("");
  const [status, setStatus] = useState<WorkStatus | "">("");
  const [reason, setReason] = useState<LeavingReason | "">("");
  const [lastDay, setLastDay] = useState("");
  const [newJob, setNewJob] = useState<NewJob | "">("");

  const hasI140 = stage !== "" && I140_STAGES.has(stage);
  const canWithdraw = stage === "i140-pending" || stage === "i140-approved";
  const i485Pending = hasI140 && i485 === "pending";

  const statusValue: WorkStatus | "" = status === "ead-only" && !i485Pending ? "other" : status;
  // Every question on screen has an answer; a question that isn't asked takes no part in the rules.
  const answered =
    stage !== "" &&
    (stage !== "i140-approved" || i140Band !== "") &&
    (!canWithdraw || withdrawn !== "") &&
    (!(stage === "i140-approved" && withdrawn === "yes") || withdrawnLate !== "") &&
    (!hasI140 || i485 !== "") &&
    (!i485Pending || i485Band !== "") &&
    statusValue !== "" &&
    reason !== "" &&
    newJob !== "";

  const result = useMemo(
    () =>
      answered
        ? checkJobChange({
            today,
            stage: stage as CaseStage,
            i140Approved: { band: i140Band || "180-plus", on: i140On },
            withdrawn: withdrawn || "no",
            withdrawnLate: withdrawnLate || "unsure",
            i485: i485 || "none",
            i485Filed: { band: i485Band || "under-180", on: i485On },
            status: status as WorkStatus,
            reason: reason as LeavingReason,
            lastDay,
            newJob: newJob as NewJob,
          })
        : null,
    [answered, today, stage, i140Band, i140On, withdrawn, withdrawnLate, i485, i485Band, i485On, status, reason, lastDay, newJob],
  );

  const example = useMemo(() => checkJobChange({ ...EXAMPLE, today }), [today]);
  const pictured = (result ?? example).findings.filter((f) => KEPT_PARTS.includes(f.key));

  const statuses: Array<{ value: WorkStatus; label: string }> = [
    { value: "h1b", label: "H-1B" },
    { value: "grace-other", label: "L-1, O-1, TN, E-1, E-2, E-3 or H-1B1" },
    ...(i485Pending ? [{ value: "ead-only" as const, label: "Only my work permit from the pending I-485" }] : []),
    { value: "other", label: "Something else, such as F-1 OPT or H-4" },
  ];

  const typedDay = (set: (v: string) => void, setBand: (b: ClockBand) => void) => (v: string) => {
    set(v);
    const b = v ? bandOf(v, today) : null;
    if (b) setBand(b);
  };

  return (
    <div className={cn("object", className)}>
      <div className="grid grid-cols-1 [&>*]:min-w-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:grid-rows-[auto_1fr]">
        <section data-answer className="p-6 sm:p-8 lg:col-start-2 lg:row-start-1 lg:border-l-2 lg:border-border" aria-labelledby={`${uid}-result`}>
          <h2 id={`${uid}-result`} className={SECTION_TITLE}>
            What happens to your case
          </h2>{" "}
          <p className="sr-only" aria-live="polite">
            {result?.findings.map((f) => `${f.title}: ${f.headline}.`).join(" ")}
          </p>{" "}
          {result ? (
            <p className="mt-2 text-base leading-relaxed text-soft">From your answers.</p>
          ) : (
            <ExampleLine className="mt-2">{"laid off on H-1B, with an I-140 approved 180 days ago or more and no new job yet. Answer the questions about your case and this becomes yours."}</ExampleLine>
          )}{" "}
          <ul className="mt-4 grid grid-cols-1 gap-2 [&>*]:min-w-0">
            {pictured.map((f) => {
              const v = verdictOf(f);
              return (
                <Fragment key={f.key}>
                  {" "}
                  <li className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-2 border-border p-4", v.box)}>
                    <span className="text-base font-bold">{keepWhole(f.title)}</span>{" "}
                    <span className="flex items-center gap-2 font-heading text-xl font-bold">
                      <v.Icon weight="fill" className="size-6 shrink-0" aria-hidden="true" />{" "}
                      <span>{v.word}</span>
                    </span>
                  </li>
                </Fragment>
              );
            })}
          </ul>
        </section>{" "}

        <form className="grid grid-cols-1 content-start gap-7 border-t-2 border-border p-6 [&>*]:min-w-0 sm:p-8 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:border-t-0" onSubmit={(e) => e.preventDefault()} aria-label="Your case">
          <Choice legend="How far has your green card case gone with this employer?" name={`${uid}-stage`} options={STAGES} value={stage} onChange={setStage} />{" "}
          {stage === "i140-approved" ? (
            <div className="min-w-0">
              <Choice legend="When was the I-140 approved?" name={`${uid}-i140`} options={BANDS} value={i140Band} onChange={(b) => { setI140Band(b); setI140On(""); }} />{" "}
              <DateField id={`${uid}-i140-on`} label="Approval date, if you have it" hint="On the I-797 approval notice. It gives the exact day." value={i140On} onChange={typedDay(setI140On, setI140Band)} />
            </div>
          ) : null}{" "}
          {canWithdraw ? (
            <Choice legend="Has the employer withdrawn the I-140?" name={`${uid}-withdrawn`} options={YES_NO} value={withdrawn} onChange={setWithdrawn} />
          ) : null}{" "}
          {stage === "i140-approved" && withdrawn === "yes" ? (
            <Choice
              legend="By then, had it been approved 180 days, or your I-485 pending 180 days?"
              name={`${uid}-late`}
              options={YES_NO}
              value={withdrawnLate}
              onChange={setWithdrawnLate}
            />
          ) : null}{" "}
          {hasI140 ? <Choice legend="Have you filed an I-485?" name={`${uid}-i485`} options={I485S} value={i485} onChange={setI485} /> : null}{" "}
          {i485Pending ? (
            <div className="min-w-0">
              <Choice legend="When did USCIS receive it?" name={`${uid}-i485-band`} options={BANDS} value={i485Band} onChange={(b) => { setI485Band(b); setI485On(""); }} />{" "}
              <DateField id={`${uid}-i485-on`} label="Receipt date, if you have it" hint="The received date on the I-797C receipt notice." value={i485On} onChange={typedDay(setI485On, setI485Band)} />
            </div>
          ) : null}{" "}
          <Choice legend="What status are you in now?" name={`${uid}-status`} options={statuses} value={statusValue} onChange={setStatus} />{" "}
          <Choice legend="Why is the job ending?" name={`${uid}-reason`} options={REASONS} value={reason} onChange={setReason} />{" "}
          {statusValue === "h1b" || statusValue === "grace-other" ? (
            <DateField id={`${uid}-last`} label="Last paid day, if you know it" hint="The 60 days start the day after it." value={lastDay} onChange={setLastDay} />
          ) : null}{" "}
          <Choice legend="What's the new job?" name={`${uid}-new`} options={NEW_JOBS} value={newJob} onChange={setNewJob} />
        </form>{" "}

        {result ? (
        <div className="border-t-2 border-border p-6 sm:p-8 lg:col-start-2 lg:row-start-2 lg:border-l-2">
          {result.dates.length ? (
              <dl className="grid grid-cols-1 gap-2 [&>*]:min-w-0">
                {result.dates.map((d) => (
                  <div key={d.key} className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-border pb-2">
                    <dt className="text-base text-soft">{keepWhole(d.label)}</dt>{" "}
                    <dd className="font-mono text-base font-bold">{longDate(d.on)}</dd>
                  </div>
                ))}
              </dl>
            ) : null}{" "}
            <ul className="mt-5 grid grid-cols-1 gap-3 [&>*]:min-w-0">
              {result.findings.map((f) => (
                <Fragment key={f.key}>
                  {" "}
                  <FindingRow f={f} />
                </Fragment>
              ))}
            </ul>{" "}
            <h3 className="mt-8 font-heading text-xl font-bold">What to do next</h3>{" "}
            <ol className="mt-3 list-decimal space-y-3 pl-6 text-base leading-relaxed">
              {result.steps.map((s) => (
                <Fragment key={s.text}>
                  {" "}
                  <li>
                    {keepWhole(s.text)}{" "}
                    {s.href ? (
                      s.href.startsWith("/") ? (
                        <IntentLink href={s.href} className="link inline-flex min-h-11 items-center gap-1">
                          {s.linkText}
                          <ArrowRightIcon className="size-4" aria-hidden="true" />
                        </IntentLink>
                      ) : (
                        <a href={s.href} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center gap-1">
                          {s.linkText}
                          <ArrowSquareOutIcon className="size-4" aria-hidden="true" />
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                      )
                    ) : null}
                  </li>
                </Fragment>
              ))}
            </ol>
        </div>
        ) : null}
      </div>{" "}
      <div className="flex items-start gap-3 border-t-2 border-border bg-muted/40 p-4 sm:px-8">
        <InfoIcon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />{" "}
        <p className="text-base leading-relaxed">
          {JOB_CHANGE_LIMIT}
        </p>
      </div>
    </div>
  );
}
