import { wageNote } from "@/lib/wageFormat";

/**
 * A wage DOL printed under a unit it can't be pay for ($100,000 "per month"), or
 * outside the range wages are compared in, stays on the page exactly as
 * printed; this says so beside it. `short` is the
 * table-cell form, with the full sentence on hover; otherwise the sentence.
 * Renders nothing for an ordinary wage.
 */
export function YearlyPayNote({
  wage,
  unit,
  short = false,
}: {
  wage: number | null | undefined;
  unit: string | null | undefined;
  short?: boolean;
}) {
  const said = wageNote(wage, unit);
  if (!said) return null;
  return short ? (
    <span className="block whitespace-normal text-sm font-normal text-muted-foreground" title={said.note}>
      {said.short}
    </span>
  ) : (
    <p className="mt-1 text-sm text-muted-foreground">{said.note}</p>
  );
}
