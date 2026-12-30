"use client";

/** The one box a fact opens into, with Save and Cancel. Fetched apart from the page (Fact.tsx): it carries the case form's rules. */

import { useEffect, useId, useRef, useState } from "react";
import { useMutation } from "convex/react";

import { api } from "@convex/_generated/api";
import { Button } from "@/components/ui/button";
import { ChoiceRow } from "@/components/ui/choice-row";
import { Input } from "@/components/ui/input";
import { keepWhole } from "@/components/ui/keep-whole";
import { DateInput } from "@/components/forms/DateInput";
import { SelectInput } from "@/components/forms/SelectInput";
import { analytics } from "@/lib/analytics";
import { planFactEdit, type FactValue } from "@/lib/cases/factEdit";
import { caseWriteErrorMessage } from "@/lib/caseWriteErrors";
import { getAllDateConstraints } from "@/lib/forms/date-constraints";
import type { CaseFormData } from "@/lib/forms/case-form-schema";
import { dayMustBeSunday } from "@/lib/perm";
import { toast } from "@/lib/toast";
import type { EditableCase, FactKind, FactSpec } from "./Fact";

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
              sundayOnly={dayMustBeSunday(field, values)}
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
