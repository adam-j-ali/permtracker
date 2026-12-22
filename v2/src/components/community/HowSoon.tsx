import Link from "next/link";

import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { windowText, withinRows, type StepFigure } from "@/lib/reportedSummary";

/**
 * "Did anyone get it within 2 months?", for one step people report: the answer in a sentence, then a bar for each
 * number of months. Every bar is a share of the same cases, the ones that finished in the figure's window, so it reads
 * how soon it came for the people who have it; people still waiting are named as left out, since counting only
 * finished cases makes a wait look shorter while it's growing. Null without the counts.
 */
export function HowSoon({ step, thing }: { step: StepFigure; /** What came: "a travel document (advance parole)". */ thing: string }) {
  const rows = withinRows(step);
  if (rows.length < 2) return null;
  // Two months is what people ask first; a step that slow says six as well, and one slower than that says the year.
  const two = rows.find((r) => r.months === 2) ?? rows[0]!;
  const next = rows.find((r) => r.months >= 6 && r.ratio >= 0.1) ?? rows[rows.length - 1]!;
  const count = (r: (typeof rows)[number]) =>
    r.count === 0 ? "None" : r.count === step.n ? `All ${formatInt(step.n)}` : `${formatInt(r.count)} of ${formatInt(step.n)} people (${r.share})`;
  const later = next.months > two.months ? `, and ${next.share === "none" ? "none" : next.count === step.n ? "all of them" : `${formatInt(next.count)} (${next.share})`} within ${next.label}` : "";
  return (
    <div className="max-w-3xl">
      <p className="text-lg leading-relaxed">
        <KeepWhole>
          {`${count(two)} had it within ${two.label} of filing${later}. These are people who reported ${thing} in ${windowText(step.windowDays)}.`}
        </KeepWhole>
      </p>{" "}
      <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 text-base">
        {rows.map((r) => (
          <div key={r.months} className="col-span-3 grid grid-cols-subgrid items-center">
            <dt className="whitespace-nowrap">{`Within ${r.label}`}</dt>{" "}
            <dd className="contents">
              <span aria-hidden="true" className="block h-5 border border-input bg-card">
                <span className="block h-full bg-chart-blue" style={{ width: `${Math.round(r.ratio * 1000) / 10}%` }} />
              </span>{" "}
              <span className="text-right font-bold tabular-nums">{r.share}</span>
            </dd>{" "}
          </div>
        ))}
      </dl>{" "}
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        People still waiting aren&apos;t in these shares, so your own odds of getting it that soon can be lower.
      </p>{" "}
      <Link href="/uscis-case-status" className="link mt-1 inline-flex min-h-11 items-center font-bold">
        Get an email when yours changes
      </Link>
    </div>
  );
}
