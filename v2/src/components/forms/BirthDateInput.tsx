"use client";

/**
 * A birth date typed as digits, never picked from a calendar: one number field (the phone shows its number pad), the
 * slashes added as the digits arrive, month first as on USCIS's forms, and the age shown beside it once the date is
 * whole. A date that isn't real, or is after today, says so under the field and stays there until it's fixed.
 * `onChange` gets the ISO day, or "" while the date is incomplete or wrong.
 */
import { useId, useState } from "react";

import { Input } from "@/components/ui/input";
import { maskTypedDate, parsePastedDate } from "@/lib/forms/pastedDate";
import { ageBetween } from "@/lib/perm";
import { cn } from "@/lib/utils";

export function BirthDateInput({
  id,
  value,
  onChange,
  today,
  className,
}: {
  id: string;
  /** The ISO day held by the form, or "". */
  value: string;
  onChange: (iso: string) => void;
  /** The reader's today, ISO, for the age and the future check. */
  today: string;
  className?: string;
}) {
  const uid = useId();
  const [text, setText] = useState(() => (value ? `${value.slice(5, 7)}/${value.slice(8, 10)}/${value.slice(0, 4)}` : ""));
  const whole = /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(text);
  const iso = whole ? parsePastedDate(text) : null;
  const problem = !whole ? null : !iso ? "That isn't a real date. Type the month first, like 03/15/2012." : iso > today ? "That's after today." : null;
  const age = iso && !problem ? ageBetween(iso, today).years : null;

  return (
    <div className={className}>
      <div className="flex items-center gap-3">
        <Input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="bday"
          placeholder="MM/DD/YYYY"
          maxLength={10}
          value={text}
          aria-invalid={problem ? true : undefined}
          aria-describedby={`${uid}-hint${problem ? ` ${uid}-err` : ""}`}
          className="max-w-[11rem] font-mono text-base tabular-nums"
          onChange={(e) => {
            const deleting = e.target.value.length < text.length;
            const next = maskTypedDate(e.target.value, { deleting });
            setText(next);
            const day = /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(next) ? parsePastedDate(next) : null;
            onChange(day && day <= today ? day : "");
          }}
        />
        <span aria-live="polite" className={cn("text-sm font-semibold", age === null && "sr-only")}>
          {age === null ? "" : `Age ${age}`}
        </span>
      </div>{" "}
      <p id={`${uid}-hint`} className="mt-1 text-sm text-muted-foreground">
        Month, day, year
      </p>{" "}
      {problem ? (
        <p id={`${uid}-err`} className="mt-1 text-sm font-semibold text-destructive">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
