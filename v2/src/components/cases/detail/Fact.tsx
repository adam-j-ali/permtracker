"use client";

/**
 * A case's fact, changed where it's shown: the pencil beside a value opens its one box in place, checked and saved as
 * the case form saves it (src/lib/cases/factEdit.ts). What DOL or a rule sets (an expiration, a filing window, an RFI's
 * due date) has no pencil. The person's own road has its own boxes (MyCaseDetails).
 */

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useMutation } from "convex/react";
import { PencilSimpleIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { ChoiceRow } from "@/components/ui/choice-row";
import { Input } from "@/components/ui/input";
import { keepWhole } from "@/components/ui/keep-whole";
import { DateInput } from "@/components/forms/DateInput";
import { SelectInput } from "@/components/forms/SelectInput";
import { analytics } from "@/lib/analytics";
import { planFactEdit, type FactField, type FactValue } from "@/lib/cases/factEdit";
import { caseWriteErrorMessage } from "@/lib/caseWriteErrors";
import { getAllDateConstraints } from "@/lib/forms/date-constraints";
import type { CaseFormData } from "@/lib/forms/case-form-schema";
import { secondAdInJournal } from "@/lib/perm";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

/** The box a fact takes: a day, a number the client is known by, plain words, dollars a year, whole days, or a choice. */
export type FactKind = "date" | "number" | "text" | "money" | "days" | "yesno" | readonly { value: string; label: string }[];

export interface FactSpec {
  field: FactField;
  label: string;
  kind?: FactKind;
}

type EditableCase = { _id: Id<"cases"> };

const YES_NO = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
] as const;

function typedOf(kind: FactKind, value: unknown): string {
  if (kind === "yesno") return value ? "yes" : "no";
  return value === undefined || value === null ? "" : String(value);
}

function valueOf(kind: FactKind, typed: string): FactValue {
  if (kind === "yesno") return typed === "yes";
  const t = typed.trim();
  if (!t) return undefined;
  if (kind === "money") return Math.round(Number(t) * 100) / 100;
  if (kind === "days") return Number(t);
  return t;
}

/** The one box, with Save and Cancel. */
export function FactEditor({ caseData, field, label, kind = "date", onDone }: FactSpec & { caseData: EditableCase; onDone: () => void }) {
  const update = useMutation(api.cases.update);
  const id = useId();
  const values = caseData as unknown as Partial<CaseFormData>;
  const [typed, setTyped] = useState(() => typedOf(kind, values[field]));
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const box = useRef<HTMLFormElement>(null);

  // The pencil that opened it is gone, so the focus moves to the box.
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("input:not([type=hidden]), select, button")?.focus();
  }, []);

  const plan = planFactEdit(caseData as unknown as Record<string, unknown>, field, valueOf(kind, typed));
  const constraint = kind === "date" ? getAllDateConstraints(values)[field] : undefined;
  const changed = Object.keys(plan.payload).length > 0;
  const says = refused ?? (changed ? (plan.problem ?? plan.doubt) : null);

  const save = async () => {
    if (!changed) return onDone();
    if (plan.problem) return setRefused(plan.problem);
    setBusy(true);
    try {
      await update({ id: caseData._id, ...plan.payload });
      analytics.capture("case_updated", { case_id: caseData._id });
      toast.success(`${label} saved`);
      onDone();
    } catch (error) {
      setRefused(caseWriteErrorMessage(error, "That didn't save. Try again in a moment."));
      setBusy(false);
    }
  };
  const type = (next: string) => {
    setTyped(next);
    setRefused(null);
  };
  const described = `${id}-says`;

  return (
    <form
      ref={box}
      noValidate
      className="relative z-20 max-w-xl"
      onKeyDown={(e) => {
        if (e.key === "Escape") onDone();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {kind === "yesno" || (typeof kind !== "string" && kind.length <= 6) ? (
        <ChoiceRow label={keepWhole(label)} options={kind === "yesno" ? YES_NO : [{ value: "", label: "Not set" }, ...kind]} value={typed} onChange={type} disabled={busy} />
      ) : (
        <>
          <label htmlFor={id} className="block text-sm font-semibold">
            {keepWhole(label)}
          </label>{" "}
          {typeof kind !== "string" ? (
            <SelectInput id={id} options={[...kind]} placeholder="Not set" value={typed} onChange={(e) => type(e.target.value)} aria-describedby={described} disabled={busy} className="mt-1 w-full" />
          ) : kind === "date" ? (
            <DateInput
              id={id}
              value={typed}
              onChange={(e) => type(e.target.value)}
              onClear={() => type("")}
              minDate={constraint?.min}
              maxDate={constraint?.max}
              sundayOnly={field === "sundayAdFirstDate" || (field === "sundayAdSecondDate" && !secondAdInJournal(values))}
              error={!!says}
              aria-describedby={described}
              disabled={busy}
              className="mt-1 w-full"
            />
          ) : (
            <Input
              id={id}
              type={kind === "money" || kind === "days" ? "number" : "text"}
              {...(kind === "money" ? { min: 0, step: "0.01", inputMode: "decimal" as const } : kind === "days" ? { min: 0, step: 1, inputMode: "numeric" as const } : {})}
              maxLength={kind === "number" ? 50 : 200}
              value={typed}
              onChange={(e) => type(e.target.value)}
              aria-invalid={!!says}
              aria-describedby={described}
              disabled={busy}
              autoComplete="off"
              className="mt-1 w-full"
              {...(kind === "number" ? { "data-private": true } : {})}
            />
          )}
        </>
      )}{" "}
      <div id={described} role="status" className="mt-2 space-y-1 text-sm empty:hidden">
        {says ? <p className="font-semibold text-data-bad-ink">{keepWhole(says)}</p> : null}
        {!says && !changed && constraint?.hint ? <p className="text-muted-foreground">{keepWhole(constraint.hint)}</p> : null}
        {changed && !plan.problem ? plan.also.map((line) => <p key={line}>{keepWhole(line)}</p>) : null}
      </div>{" "}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" loading={busy} className="min-h-11">
          Save
        </Button>{" "}
        <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Which fact is open, and the focus back on its button once it closes. */
export function useFactEditing() {
  const [open, setOpen] = useState<FactField | null>(null);
  const back = useRef<FactField | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open || !back.current) return;
    root.current?.querySelector<HTMLElement>(`[data-fact="${back.current}"]`)?.focus();
    back.current = null;
  }, [open]);
  return {
    open,
    root,
    start: (field: FactField) => setOpen(field),
    done: () => {
      back.current = open;
      setOpen(null);
    },
  };
}

/** One cell of a card's field grid, with its pencil. `children` is the value as the card shows it. */
export function Fact({ caseData, field, label, kind = "date", children }: FactSpec & { caseData: EditableCase; children: ReactNode }) {
  const { open, root, start, done } = useFactEditing();
  return (
    <div ref={root} className={cn("field-cell", open && "is-editing")}>
      {open ? (
        <FactEditor caseData={caseData} field={field} label={label} kind={kind} onDone={done} />
      ) : (
        <>
          <div className="fc-label">{keepWhole(label)}</div>{" "}
          <div className="flex min-w-0 items-center justify-between gap-1 max-sm:justify-end">
            {children}{" "}
            <button
              type="button"
              data-fact={field}
              onClick={() => start(field)}
              aria-label={`Edit ${label}`}
              className="-my-2.5 -mr-3 inline-flex size-11 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PencilSimpleIcon aria-hidden="true" className="size-4" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** A card drawn as a picture (a job order's bar, a posting's calendar) lists its facts under it, each a button that opens its box. */
export function FactButtons({ caseData, facts }: { caseData: EditableCase; facts: readonly FactSpec[] }) {
  const { open, root, start, done } = useFactEditing();
  const at = facts.find((f) => f.field === open);
  return (
    <div ref={root} className="relative z-20 mt-3 border-t border-border pt-2">
      {at ? (
        <FactEditor key={at.field} caseData={caseData} {...at} onDone={done} />
      ) : (
        <div className="flex flex-wrap gap-x-4">
          {facts.map((f) => (
            <button key={f.field} type="button" data-fact={f.field} onClick={() => start(f.field)} aria-label={`Edit ${f.label}`} className="link inline-flex min-h-11 items-center gap-1 text-sm font-semibold">
              <PencilSimpleIcon aria-hidden="true" className="size-4" />
              {f.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
