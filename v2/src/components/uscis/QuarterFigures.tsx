import { GavelIcon, HourglassMediumIcon, SealCheckIcon, TrayIcon, UsersIcon } from "@phosphor-icons/react/ssr";

import { Figure, FigureRow } from "@/components/data/FigureRow";
import { formatInt, formatShare } from "@/lib/format";
import { upperFirst } from "@convex/lib/format";
import { quarterCompare, quarterMoved, type PackedQuarter } from "@/lib/quarterPick";
import { approvedShare, FORM_PAGES } from "@/lib/uscisForms";
import { monthsPhrase } from "@/lib/uscisQuarterlyShape";

/**
 * One quarter's figures for a USCIS form's page (the pick, src/components/uscis/QuarterPickPanel.tsx): what came in,
 * what was decided, the share approved, what waited at the quarter's end and the lead line's median, each with how it
 * moved against the quarter before and, under it, against the same quarter a year before. Drawn on the server.
 */
export function QuarterFigures({
  quarters,
  at,
  form,
  medianLabel,
}: {
  quarters: readonly PackedQuarter[];
  at: string;
  form: string;
  medianLabel: string | null;
}) {
  const { picked: q, before, yearAgo } = quarterCompare(quarters, at);
  if (!q) return null;
  const words = FORM_PAGES.find((p) => p.form === form)?.outcomeWords;
  const share = approvedShare(q);
  const shareOf = (x: PackedQuarter | null) => (x ? approvedShare(x) : null);
  const split = q.approved !== null && q.denied !== null;
  // A form USCIS doesn't split (the N-648) has its completions for what was decided.
  const decided = (x: PackedQuarter | null) => (!x ? null : split ? (x.approved !== null && x.denied !== null ? x.approved + x.denied : null) : x.completed);
  const yearWords = (t: ReturnType<typeof quarterMoved>) => (t ? t.text.charAt(0).toUpperCase() + t.text.slice(1) : undefined);
  const info = <T extends { tone: string } | undefined>(t: T) => (t ? { ...t, tone: "info" as const } : undefined);
  return (
    <FigureRow>
      {q.received !== null ? (
        <Figure
          kind="official"
          label={`${form}s received`}
          icon={<TrayIcon weight="bold" className="text-primary-text" />}
          value={formatInt(q.received)}
          trend={info(quarterMoved(q.received, before?.received ?? null, before?.label ?? "", "good"))}
          note={yearWords(yearAgo ? quarterMoved(q.received, yearAgo.received, yearAgo.label, "good") : undefined) ?? q.label}
        />
      ) : null}{" "}
      {decided(q) !== null ? (
        <Figure
          kind="official"
          label={!split ? "Decided" : words ? upperFirst(`${words.granted}, ${words.refused}`) : "Approved or denied"}
          icon={<GavelIcon weight="bold" className="text-primary-text" />}
          value={formatInt(decided(q)!)}
          trend={quarterMoved(decided(q), decided(before), before?.label ?? "", "good")}
          note={yearWords(yearAgo ? quarterMoved(decided(q), decided(yearAgo), yearAgo.label, "good") : undefined) ?? q.label}
        />
      ) : null}{" "}
      {share !== null ? (
        <Figure
          kind="official"
          label={`${upperFirst(words?.granted ?? "approved")}, of those decided`}
          icon={<SealCheckIcon weight="bold" className="text-primary-text" />}
          value={formatShare(share)}
          trend={quarterMoved(share, shareOf(before), before?.label ?? "", "good", "share")}
          note={yearWords(yearAgo ? quarterMoved(share, shareOf(yearAgo), yearAgo.label, "good", "share") : undefined) ?? q.label}
        />
      ) : null}{" "}
      {q.pending !== null ? (
        <Figure
          kind="official"
          label="Waiting at the quarter's end"
          icon={<UsersIcon weight="bold" className="text-primary-text" />}
          value={formatInt(q.pending)}
          trend={quarterMoved(q.pending, before?.pending ?? null, before?.label ?? "", "bad")}
          note={yearWords(yearAgo ? quarterMoved(q.pending, yearAgo.pending, yearAgo.label, "bad") : undefined) ?? q.label}
        />
      ) : null}{" "}
      {q.median !== null ? (
        <Figure
          kind="official"
          tone="ink"
          label={`Median${medianLabel ? `, ${medianLabel}` : ""}`}
          icon={<HourglassMediumIcon weight="bold" />}
          value={monthsPhrase(q.median)}
          trend={quarterMoved(q.median, before?.median ?? null, before?.label ?? "", "bad", "months")}
          note={yearWords(yearAgo ? quarterMoved(q.median, yearAgo.median, yearAgo.label, "bad", "months") : undefined) ?? q.label}
        />
      ) : null}
    </FigureRow>
  );
}
