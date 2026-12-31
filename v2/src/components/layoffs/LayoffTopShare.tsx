import { IntentLink } from "@/components/ui/intent-link";

import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";

/** How many of every 100 yeses the busiest employer gave, as a figure and a sentence; a real share never reads 0. */
export function LayoffTopShare({
  topName,
  topSlug,
  topYes,
  totalYes,
  fyLabel,
  className,
}: {
  topName: string;
  topSlug: string | null;
  topYes: number;
  totalYes: number;
  /** "fiscal year 2026 so far". */
  fyLabel: string;
  className?: string;
}) {
  const share = totalYes > 0 && topYes > 0 ? Math.max(1, Math.round((topYes / totalYes) * 100)) : 0;
  const name = topSlug ? (
    <IntentLink href={`/perm-employers/${topSlug}`} className="link">
      {topName}
    </IntentLink>
  ) : (
    topName
  );
  return (
    <div className={cn(className)}>
      <p className="font-heading text-5xl font-bold leading-none tabular-nums sm:text-6xl">
        {share} <span className="text-2xl font-bold sm:text-3xl">of every 100</span>
      </p>{" "}
      <p className="mt-3 max-w-md text-lg leading-relaxed">
        applications that reported a layoff in {fyLabel} were filed by {name}: {formatInt(topYes)} of{" "}
        {formatInt(totalYes)}.
      </p>
    </div>
  );
}
