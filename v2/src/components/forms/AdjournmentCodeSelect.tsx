import { ChoiceRow } from "@/components/ui/choice-row";
import { LISTED_CODES, adjournmentCode, codeWithVenue, venueAsked, type ClockEffect } from "@convex/lib/asylumCourt";

/** What a hearing's code does to the work permit clock, in the words every list of the codes uses. */
export const CLOCK_WORDS: Readonly<Record<ClockEffect, string>> = {
  runs: "runs the clock",
  stops: "stops the clock",
  neutral: "leaves the clock unchanged",
};

/** 8A and 8B: what they do depends on the question asked when one is picked. */
export const VENUE_WORDS = "stops the clock, or keeps the clock running if the judge moved the case to another court";

const MOVED = [
  { value: "no", label: "No" },
  { value: "yes", label: "Yes" },
] as const;

/**
 * One hearing's adjournment code, picked from EOIR's own list (convex/lib/asylumCourt.ts): the case form and the
 * calculator. 8A and 8B run the clock only for a change of venue the judge granted, so picking one asks that in plain
 * words; until it's answered the code counts as the list prints it, stopping the clock.
 */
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
  const picked = adjournmentCode(value);
  return (
    <>
      <select id={id} name={id} value={picked?.code ?? ""} onChange={(e) => onChange(e.target.value || undefined)} className={className}>
        <option value="">Not known yet</option>
        {LISTED_CODES.map((c) => (
          <option key={c.code} value={c.code}>
            {venueAsked(c.code) ? `${c.code}: ${c.name}` : `${c.code}, ${CLOCK_WORDS[c.effect]}: ${c.name}`}
          </option>
        ))}
      </select>{" "}
      {picked && venueAsked(picked.code) ? (
        <div className="mt-3">
          <ChoiceRow
            label="Did the judge move the case to another court?"
            options={MOVED}
            value={picked.value === picked.code ? "no" : "yes"}
            onChange={(v) => onChange(codeWithVenue(picked.code, v === "yes"))}
          />{" "}
          <p className="mt-1 text-sm text-muted-foreground">The clock runs if they did, and stops if they didn&apos;t.</p>
        </div>
      ) : null}
    </>
  );
}
