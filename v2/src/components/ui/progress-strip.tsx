import type { ReactNode } from "react";

/**
 * The one look for "how far along": words over a bar. The part behind the reader is green, the screen they're on lime,
 * the rest open. Every form, setup and question flow draws its progress with this.
 *
 * `share` and `done` run from 0 to 1; `words` sit above the bar and `valueText` is what a screen reader hears on it.
 * `announce` reads the words out each time they change, for a flow that doesn't move focus to the new screen.
 */
export function ProgressStrip({
  label,
  share,
  done,
  words,
  valueText,
  announce = false,
  className,
}: {
  label: string;
  share: number;
  done: number;
  words: ReactNode;
  valueText: string;
  announce?: boolean;
  className?: string;
}) {
  const pct = Math.round(share * 100);
  const donePct = Math.round(done * 100);
  return (
    <div className={className}>
      <p
        className="text-sm font-semibold text-foreground"
        aria-hidden={announce ? undefined : "true"}
        aria-live={announce ? "polite" : undefined}
      >
        {words}
      </p>{" "}
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={valueText}
        className="mt-2 flex h-3 border-2 border-foreground bg-card"
      >
        <span className="h-full bg-[var(--chart-green)]" style={{ width: `${donePct}%` }} />
        {pct > donePct ? <span className="h-full border-l-2 border-foreground bg-primary" style={{ width: `${pct - donePct}%` }} /> : null}
      </div>
    </div>
  );
}
