import type { Mark } from "@/lib/compare/trackers";
import { cn } from "@/lib/utils";

/**
 * A mark's word and its icon, shared by the grid (TrackerMatrix, a server part) and the evidence list under it
 * (RivalEvidence, a client part), so it imports nothing but types: the icons are the page's one sprite
 * (MarkSprite), pointed to with <use>.
 */
export const MARK_WORD: Record<Mark, string> = {
  yes: "Yes",
  partial: "Partly",
  no: "No",
  unknown: "Couldn't check",
};

function Glyph({ id }: { id: "tm-check" | "tm-minus" | "tm-question" }) {
  return (
    <svg aria-hidden="true" className="size-4">
      <use href={`#${id}`} />
    </svg>
  );
}

export function MarkIcon({ mark, className }: { mark: Mark; className?: string }) {
  if (mark === "yes")
    return (
      <span aria-hidden="true" className={cn("tm-mark tm-yes", className)}>
        <Glyph id="tm-check" />
      </span>
    );
  if (mark === "partial")
    return (
      <span aria-hidden="true" className={cn("tm-mark tm-partial", className)}>
        <span className="size-2.5 bg-foreground" />
      </span>
    );
  if (mark === "no")
    return (
      <span aria-hidden="true" className={cn("tm-mark tm-no", className)}>
        <Glyph id="tm-minus" />
      </span>
    );
  return (
    <span aria-hidden="true" className={cn("tm-mark tm-unknown", className)}>
      <Glyph id="tm-question" />
    </span>
  );
}
