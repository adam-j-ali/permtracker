/**
 * A step's number on the road: an ink square, as the road's stations are drawn. One part for the menu's step headings
 * and the data rail's, so a step reads the same wherever it's listed.
 */
export function StepNumber({ n, small = false }: { n: number; small?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={
        small
          ? "inline-grid size-5 shrink-0 place-items-center bg-foreground font-mono text-xs font-bold text-background"
          : "inline-grid size-6 shrink-0 place-items-center bg-foreground font-mono text-sm font-bold text-background"
      }
    >
      {n}
    </span>
  );
}
