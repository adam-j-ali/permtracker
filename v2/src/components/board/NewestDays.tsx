import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { KeepWhole } from "@/components/ui/keep-whole";
import type { NewestDays as Days } from "@/lib/db/newestDays";
import { formatInt } from "@/lib/format";
import type { NewestDay } from "@/lib/newestDays";
import { cn } from "@/lib/utils";
import { monthDay } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";

const LINES: { key: keyof Days; name: string; good: string; bad: string; other: string; note?: string; href: string; link: string }[] = [
  { key: "pwd", name: "PERM wage requests", good: "wage set", bad: "denied", other: "withdrawn or returned", href: "/pwd-cases", link: "Wage requests" },
  { key: "lca", name: "H-1B LCAs", good: "certified", bad: "denied", other: "withdrawn", href: "/lca-cases", link: "H-1B LCAs" },
  { key: "seasonal", name: "H-2A, H-2B and CW-1", good: "certified or wage set", bad: "denied", other: "withdrawn or other", href: "/seasonal-cases", link: "H-2A, H-2B and CW-1 filings" },
  { key: "uscis", name: "USCIS", good: "approved", bad: "denied, revoked or rejected", other: "withdrawn or closed", note: "Counted in our sample of receipt numbers, so USCIS's own total is higher. The newest day that's fully counted.", href: "/uscis-decisions", link: "USCIS decisions by day" },
];
const FILL = { good: "bg-data-good-ink", bad: "bg-data-bad-ink", other: "bg-data-purple-ink" } as const;

function Tile({ line, d }: { line: (typeof LINES)[number]; d: NewestDay }) {
  const total = d.good + d.bad + d.other;
  const parts = (["good", "bad", "other"] as const).map((k) => ({ k, n: d[k], word: line[k] })).filter((p) => p.n > 0);
  // A bar of one colour says nothing its count doesn't.
  const oneSided = parts.some((p) => p.n / total >= 0.95);
  return (
    <li className="flex flex-col bg-tint p-5">
      <h3 className="font-heading text-lg font-bold">
        <KeepWhole>{line.name}</KeepWhole>
      </h3>{" "}
      <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
        <span className="font-heading text-4xl font-bold tabular-nums">{formatInt(total)}</span>{" "}
        <span className="text-base text-soft">{`decided on ${monthDay(d.day) ?? d.day}`}</span>
      </p>{" "}
      {oneSided ? null : (
        <div aria-hidden="true" className="mt-3 flex h-5 border-2 border-foreground">
          {parts.map((p) => (
            <div key={p.k} className={cn("h-full", FILL[p.k])} style={{ width: `${(p.n / total) * 100}%`, minWidth: "4px" }} />
          ))}
        </div>
      )}{" "}
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-base">
        {parts.map((p) => (
          <li key={p.k} className="inline-flex items-center gap-2">
            <span aria-hidden="true" className={cn("size-3.5 shrink-0", FILL[p.k])} />{" "}
            <span>
              <span className="font-mono font-semibold tabular-nums">{formatInt(p.n)}</span> {p.word}
            </span>{" "}
          </li>
        ))}
      </ul>{" "}
      {line.note ? <p className="mt-2 text-sm text-soft">{line.note}</p> : null}{" "}
      <IntentLink href={line.key === "uscis" ? `${line.href}?day=${d.day}` : line.href} className="link mt-auto inline-flex min-h-11 items-center pt-2 font-bold">
        <KeepWhole>{line.link}</KeepWhole>
      </IntentLink>
    </li>
  );
}

/** The other lines' newest finished day, one tile each. A line whose day couldn't be read is left out. */
export function NewestDays({ days, className }: { days: Days; className?: string }) {
  const shown = LINES.flatMap((line) => (days[line.key] ? [{ line, d: days[line.key]! }] : []));
  if (shown.length === 0) return null;
  return (
    <section aria-labelledby="other-lines" className={className}>
      <h2 id="other-lines" className={SECTION_TITLE}>
        The newest day everywhere else
      </h2>{" "}
      <ul className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        {shown.map(({ line, d }) => (
          <Fragment key={line.key}>
            {" "}
            <Tile line={line} d={d} />
          </Fragment>
        ))}
      </ul>
    </section>
  );
}
