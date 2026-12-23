"use client";

import { ChoiceBox } from "@/components/ui/time-frame";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import type { AwaitingHistory } from "@/lib/awaitingHistory";
import { formatInt } from "@/lib/format";
import { monthLabel as name } from "@/lib/uscisQuarterlyShape";

/**
 * The newest count of approved petitions waiting against any older count held, cell by cell. The section above keeps
 * the count just before; this opens on a pick, kept in the address.
 */
export function AwaitingSince({ history, labels }: { history: AwaitingHistory; labels: Readonly<Record<string, string>> }) {
  const newest = history.asOfs.length - 1;
  const older = history.asOfs.slice(0, newest).reverse();
  const asked = useUrlSearchParams().get("since") ?? "";
  const since = older.includes(asked) ? asked : "";
  const then = since ? history.counts[history.asOfs.indexOf(since)]! : null;
  const moves = then
    ? history.keys.flatMap((key, i) => {
        const now = history.counts[newest]![i];
        const was = then[i];
        if (now === null || now === undefined || was === null || was === undefined) return [];
        const [country, category] = key.split("|") as [string, string];
        return [{ key, country, category, was, now }];
      })
    : [];
  return (
    <div className="mt-4">
      <div className="flex flex-wrap">
        <ChoiceBox label="Compare with an older count" value={since} onChange={(v) => patchAddress({ since: v || null })}>
          <option value="">{"Pick a count "}</option>
          {older.map((d) => (
            <option key={d} value={d}>{`${name(d)} `}</option>
          ))}
        </ChoiceBox>
      </div>{" "}
      {since ? (
        <ul className="mt-3 text-base" aria-live="polite">
          {moves.map((m) => (
            <li key={m.key} className="flex flex-wrap justify-between gap-x-4 border-b border-border py-2">
              <span>{`${m.country === "TOTAL" ? "Every country" : m.country}, ${m.category === "TOTAL" ? "every category" : (labels[m.category] ?? m.category)}`}</span>{" "}
              <span className="font-mono tabular-nums">
                {`${formatInt(m.was)} to ${formatInt(m.now)}, ${m.now === m.was ? "no change" : `${m.now > m.was ? "up" : "down"} ${formatInt(Math.abs(m.now - m.was))}`}`}
              </span>{" "}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
