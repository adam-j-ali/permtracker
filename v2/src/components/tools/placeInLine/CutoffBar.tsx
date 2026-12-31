import type { CutoffZones } from "@/lib/placeInLine";
import { cn } from "@/lib/utils";

const ZONES = [
  { key: "approve", word: "Approved", cls: "bg-data-good" },
  { key: "file", word: "Can file", cls: "bg-data-info" },
  { key: "wait", word: "Waiting", cls: "bg-data-warn" },
] as const;

/** A zone narrower than this holds no word: the rows under the bar name it. */
const WORD_ROOM = 20;

/** The line as one bar of priority dates, oldest on the left, today on the right, with the reader's date on it. */
export function CutoffBar({ zones, label }: { zones: CutoffZones; label: string }) {
  const widths = { approve: zones.approve, file: zones.file - zones.approve, wait: 100 - zones.file };
  return (
    <div role="img" aria-label={label} className={cn(zones.you !== null && "pt-9")}>
      <div className="relative flex h-12 border-2 border-foreground">
        {ZONES.map(({ key, word, cls }) =>
          widths[key] > 0 ? (
            <span key={key} className={cn("grid h-full place-items-center overflow-hidden text-sm font-bold text-black", cls)} style={{ width: `${widths[key]}%` }}>
              {widths[key] >= WORD_ROOM ? word : ""}{" "}
            </span>
          ) : null,
        )}
        {zones.you !== null ? (
          <span className="absolute -top-9 bottom-0 w-1 -translate-x-1/2 bg-foreground" style={{ left: `clamp(2px, ${zones.you}%, calc(100% - 2px))` }}>
            <span className={cn("absolute top-0 bg-foreground px-2 py-0.5 text-sm font-bold text-background", zones.you > 50 ? "right-0" : "left-0")}>You</span>
          </span>
        ) : null}
      </div>
      <p className="mt-1 flex justify-between text-sm text-soft">
        <span>{zones.from.slice(0, 4)}</span> <span>Today</span>
      </p>
    </div>
  );
}

/** What the bar's three colours mean, once, for a page that draws more than one. */
export function CutoffKey({ className }: { className?: string }) {
  const says = { approve: "A green card can be approved", file: "An I-485 can be filed", wait: "Waiting" } as const;
  return (
    <ul className={cn("flex flex-wrap gap-x-6 gap-y-1 text-base", className)}>
      {ZONES.map(({ key, cls }) => (
        <li key={key} className="inline-flex items-center gap-2">
          <span aria-hidden="true" className={cn("size-4 shrink-0 border-2 border-foreground", cls)} /> {says[key]}{" "}
        </li>
      ))}
    </ul>
  );
}

/** The colour a zone is drawn in, for the row that names it. */
export const ZONE_FILL: Record<(typeof ZONES)[number]["key"], string> = { approve: ZONES[0].cls, file: ZONES[1].cls, wait: ZONES[2].cls };
