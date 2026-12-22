import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { seasonalSteps } from "@/lib/myCase/seasonalSteps";
import { cn } from "@/lib/utils";

/** A worker's own H-2A, H-2B or CW-1 case at a glance: its two steps, its numbers, and its page for the rest. */
export function SeasonalCard({ c, title }: { c: Record<string, unknown> & { _id: string }; title: string }): ReactNode {
  const heading = `seasonal-${c._id}`;
  const number = typeof c.h2CaseNumber === "string" ? c.h2CaseNumber : null;
  const receipt = typeof c.h2ReceiptNumber === "string" ? c.h2ReceiptNumber : null;
  return (
    <section aria-labelledby={heading} className="object object-mine p-5 sm:p-7">
      <h2 id={heading} className="font-heading text-2xl font-bold">
        {keepWhole(title)}
      </h2>{" "}
      <ol aria-label="Step by step" className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {seasonalSteps(c).map((s) => (
          <li
            key={s.key}
            aria-current={s.state === "now" ? "step" : undefined}
            className={cn("border-2 p-4", s.state === "now" ? "border-foreground bg-tint" : "border-border bg-card")}
          >
            <span className="block font-semibold">{s.name}</span>{" "}
            <span className="block text-sm text-muted-foreground">{s.note}</span>
          </li>
        ))}
      </ol>{" "}
      <dl className="mt-6 grid grid-cols-1 gap-x-8 gap-y-2 text-base sm:grid-cols-2">
        {number ? (
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-border pb-2">
            <dt>Labor certification</dt>{" "}
            <dd>
              <Link href={`/perm-case-status?case=${encodeURIComponent(number)}`} className="link inline-flex min-h-11 items-center font-mono text-sm" data-private>
                {number}
              </Link>
            </dd>
          </div>
        ) : null}{" "}
        {receipt ? (
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-border pb-2">
            <dt>Petition receipt</dt>{" "}
            <dd>
              <Link href={`/uscis-case-status?receipt=${encodeURIComponent(receipt)}`} className="link inline-flex min-h-11 items-center font-mono text-sm" data-private>
                {receipt}
              </Link>
            </dd>
          </div>
        ) : null}
      </dl>{" "}
      <p className="mt-4">
        <Link href={`/cases/${c._id}`} className="link inline-flex min-h-11 items-center gap-1 font-semibold">
          <KeepWhole>{"This case's dates"}</KeepWhole> <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4" />
        </Link>
      </p>
    </section>
  );
}
