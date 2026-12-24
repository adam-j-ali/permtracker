"use client";

import dynamic from "next/dynamic";
import { useId, useState, type ReactNode } from "react";
import { useMutation } from "convex/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { SocPicker } from "@/components/soc/SocPicker";
import { Button } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { WAGE_LEVEL_CHOICES } from "@/lib/caseChoices";
import { plainError } from "@/lib/caseWriteErrors";
import { JOB_LEVEL_QUESTIONS_OPEN } from "@/lib/myCase/jobLevelQuestions";
import { SOC_CODE_RE } from "@/lib/socCode";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { JobStateWages } from "./JobStateWages";
import { FoldCaret } from "@/components/data/Fold";

// Asked for by few, so its questions load only when opened.
const LevelEstimator = dynamic(() => import("@/components/tools/LevelEstimator").then((m) => m.LevelEstimator));

const CONTROL = "h-12 w-full min-w-0 border-2 border-input bg-card px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
const STATES = Object.entries(US_STATE_NAMES).sort((a, b) => a[1].localeCompare(b[1]));

type Field = "socCode" | "jobOrderState" | "pwdWageLevel";
const skipKey = (field: Field) => `jobLevel:${field}`;
const text = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * Three optional questions on a person's own PERM case (the job, the state they work in, the level on the wage
 * determination), and what they buy: DOL's four wage levels for that job there, and the level the job will likely get.
 * They're asked one at a time, each with a Skip. A skipped one isn't asked again, and stays reachable in a fold that starts shut. The fields are the
 * case's own (socCode, jobOrderState, pwdWageLevel).
 */
export function JobLevelCard({
  caseId,
  caseData,
  skip,
  onSkip,
  open = JOB_LEVEL_QUESTIONS_OPEN,
}: {
  caseId: Id<"cases">;
  caseData: Record<string, unknown>;
  skip: ReadonlySet<string>;
  onSkip: (key: string) => void;
  open?: boolean;
}) {
  const [changing, setChanging] = useState<Field | null>(null);
  if (!open) return null;
  const soc = text(caseData.socCode);
  const state = text(caseData.jobOrderState);
  const level = text(caseData.pwdWageLevel);
  const answered: Record<Field, string> = {
    socCode: soc ? `${soc} ${text(caseData.socTitle)}`.trim() : "",
    jobOrderState: state ? (US_STATE_NAMES[state] ?? state) : "",
    pwdWageLevel: level,
  };
  const labels: Record<Field, string> = { socCode: "Your job", jobOrderState: "The state you work in", pwdWageLevel: "Wage level on the wage determination" };
  const fields = Object.keys(labels) as Field[];
  // One at a time: the next question comes once this one is saved or skipped.
  const next = fields.find((f) => !answered[f] && !skip.has(skipKey(f)));
  const skipped = fields.filter((f) => !answered[f] && skip.has(skipKey(f)));
  const ask = (field: Field, onSkipped?: () => void) => (
    <Question
      key={field}
      caseId={caseId}
      field={field}
      label={labels[field]}
      value={field === "socCode" ? soc : field === "jobOrderState" ? state : level}
      positionTitle={text(caseData.positionTitle)}
      onDone={() => setChanging(null)}
      secondary={onSkipped ? "Skip" : changing === field ? "Cancel" : null}
      onSecondary={onSkipped ?? (() => setChanging(null))}
    />
  );
  return (
    <section aria-labelledby="job-level-title" className="object p-4 sm:p-6">
      <h3 id="job-level-title" className="font-heading text-xl font-bold">
        What DOL says your job should pay
      </h3>{" "}
      <p className="mt-1 text-base">
        <KeepWhole>{soc && state ? "DOL's four wage levels for your job, where you work." : "Add your job and the state you work in, and this shows DOL's four wage levels for it."}</KeepWhole>
      </p>{" "}
      {fields
        .filter((f) => answered[f])
        .map((f) =>
          changing === f ? (
            ask(f)
          ) : (
            <div key={f} className="mt-3 flex flex-wrap items-center gap-x-3">
              <p className="min-w-0 text-base">
                <span className="font-semibold">{labels[f]}:</span> <span>{answered[f]}</span>
              </p>{" "}
              <Button type="button" variant="ghost" size="sm" className="min-h-11" aria-label={`Change: ${labels[f]}`} onClick={() => setChanging(f)}>
                Change
              </Button>
            </div>
          ),
        )}{" "}
      {next && changing === null ? ask(next, () => onSkip(skipKey(next))) : null}{" "}
      {skipped.length > 0 ? (
        <details className="group/fold mt-3">
          <summary className="link inline-flex min-h-11 cursor-pointer items-center text-base font-bold gap-1.5">Add what you skipped{" "}<FoldCaret /></summary>{" "}
          {skipped.map((f) => ask(f))}
        </details>
      ) : null}{" "}
      {soc && state ? <JobStateWages soc={soc} state={state} /> : null}{" "}
      {soc && !level ? <Estimate soc={soc} /> : null}
    </section>
  );
}

function Estimate({ soc }: { soc: string }) {
  const [shown, setShown] = useState(false);
  return (
    <details className="group/fold mt-3" onToggle={(e) => e.currentTarget.open && setShown(true)}>
      <summary className="link inline-flex min-h-11 cursor-pointer items-center text-base font-bold gap-1.5">Which wage level will DOL likely give this job?{" "}<FoldCaret /></summary>{" "}
      {shown ? <LevelEstimator soc={soc} /> : null}
    </details>
  );
}

function Question({
  caseId,
  field,
  label,
  value,
  positionTitle,
  onDone,
  secondary,
  onSecondary,
}: {
  caseId: Id<"cases">;
  field: Field;
  label: string;
  value: string;
  positionTitle: string;
  onDone: () => void;
  secondary: ReactNode;
  onSecondary: () => void;
}) {
  const update = useMutation(api.cases.update);
  const id = useId();
  const [draft, setDraft] = useState(value);
  const [title, setTitle] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const save = async () => {
    // Words typed in the job box aren't a code: only a picked one is saved.
    if (!draft || (field === "socCode" && !SOC_CODE_RE.test(draft))) {
      setNote(field === "socCode" ? "Pick a job from the list, or type a code such as 15-1252." : "Choose one first.");
      return;
    }
    setBusy(true);
    setNote("");
    try {
      // The title goes with its code: a new code typed by hand has none, and the same code keeps the one it has.
      const titled = field === "socCode" && draft !== value ? { socTitle: title } : {};
      await update({ id: caseId, [field]: draft, ...titled } as Parameters<typeof update>[0]);
      onDone();
    } catch (e) {
      setNote(plainError(e, "That couldn't be saved just now. Try again in a minute."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="mt-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label htmlFor={id} className="block text-base font-semibold">
        {label}
      </label>{" "}
      <div className="mt-1">
        {field === "socCode" ? (
          <SocPicker
            id={id}
            value={draft}
            onChange={(v) => {
              setDraft(v);
              setTitle(null);
            }}
            onPick={(o) => {
              setDraft(o.soc);
              setTitle(o.title);
            }}
            suggestFrom={positionTitle}
            placeholder={positionTitle ? `Codes for ${positionTitle}` : "Software developers, or 15-1252"}
            className={CONTROL}
          />
        ) : (
          <select id={id} value={draft} onChange={(e) => setDraft(e.target.value)} className={CONTROL}>
            <option value="">Choose one</option>
            {(field === "jobOrderState" ? STATES.map(([code, name]) => ({ value: code, label: name })) : WAGE_LEVEL_CHOICES).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}
      </div>{" "}
      <p role="status" className={note ? "mt-2 text-sm font-semibold text-data-warn-ink" : "sr-only"}>
        {note}
      </p>{" "}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="submit" size="sm" loading={busy} className="min-h-11" aria-label={`Save: ${label}`}>
          Save
        </Button>{" "}
        {secondary ? (
          <Button type="button" variant="ghost" size="sm" className="min-h-11" aria-label={`${String(secondary)}: ${label}`} onClick={onSecondary} disabled={busy}>
            {secondary}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
