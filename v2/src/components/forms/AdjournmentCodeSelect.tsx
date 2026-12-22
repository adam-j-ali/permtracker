import { ADJOURNMENT_CODES, type ClockEffect } from "@convex/lib/asylumCourt";

/** What a hearing's code does to the work permit clock, in the words every list of the codes uses. */
export const CLOCK_WORDS: Readonly<Record<ClockEffect, string>> = {
  runs: "runs the clock",
  stops: "stops the clock",
  neutral: "leaves the clock as it was",
};

/** One hearing's adjournment code, picked from EOIR's own list (convex/lib/asylumCourt.ts): the case form and the calculator. */
export function AdjournmentCodeSelect({
  id,
  value,
  onChange,
  className,
}: {
  id: string;
  value: string | undefined;
  onChange: (code: string | undefined) => void;
  className?: string;
}) {
  return (
    <select id={id} name={id} value={value || ""} onChange={(e) => onChange(e.target.value || undefined)} className={className}>
      <option value="">Not known yet</option>
      {ADJOURNMENT_CODES.map((c) => (
        <option key={c.value} value={c.value}>
          {`${c.code}, ${CLOCK_WORDS[c.effect]}: ${c.name}`}
        </option>
      ))}
    </select>
  );
}
