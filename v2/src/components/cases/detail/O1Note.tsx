"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { longDate } from "@convex/lib/months";
import { EB1A_PAGE, o1PeriodLines, o1RfeWaiting } from "@convex/lib/o1Road";
import { KeepWhole } from "@/components/ui/keep-whole";
import { O_PREMIUM } from "@/lib/o1Posted";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";

const day = (d: string) => longDate(d) ?? d;

/**
 * Under an O-1 road's decision while a request for evidence waits for its answer: the day USCIS asked, and that the
 * estimate waits for the answer (premium processing starts a new period from it, 8 CFR 106.4(f)(3)).
 */
export function O1RfeNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const asked = o1RfeWaiting(caseData);
  if (!asked) return null;
  const premium = caseData.o1Premium === "yes";
  return (
    <p className={cn("text-base leading-relaxed", className)}>
      <KeepWhole>
        {`USCIS asked for evidence on ${day(asked)}. Add the day the answer was sent, and the estimate starts again from it.` +
          (premium ? ` With premium processing, a new period of ${O_PREMIUM.businessDays} business days starts when USCIS receives the answer.` : "")}
      </KeepWhole>
    </p>
  );
}

/**
 * Under an O-1 road's period: where the period on the approval notice stands today, when an extension has to be filed
 * by (convex/lib/o1Road.ts, from 8 CFR 214.2(o)), and the road on to a green card the person can file for themselves,
 * EB-1A, on the site's own page for it. On a client's case (`client`) the period alone, worded for the person managing it.
 */
export function O1PeriodNote({ caseData, client = false, className }: { caseData: Record<string, unknown>; client?: boolean; className?: string }): ReactNode {
  const lines = o1PeriodLines(caseData, readerToday(), day, client);
  if (client && lines.length === 0) return null;
  return (
    <div className={cn("space-y-2 text-base leading-relaxed", className)}>
      {lines.map((line, i) => (
        <p key={line} className={i === 0 ? "font-semibold" : undefined}>
          <KeepWhole>{line}</KeepWhole>
        </p>
      ))}{" "}
      {client ? null : <O1GreenCardNote />}
    </div>
  );
}

/**
 * The road from an O-1 to a green card, in two sentences and a link: 8 CFR 214.2(o)(13) lets the person hold an O-1
 * while lawfully seeking permanent residence, and 8 CFR 204.5(h) lets them petition for EB-1A themselves, with no job
 * offer and no labor certification. The site's EB-1A page carries the rest; no EB-1 road is built here.
 */
export function O1GreenCardNote(): ReactNode {
  return (
    <>
      <p>
        <KeepWhole>
          An O-1 can be held while you seek a green card. EB-1A, for extraordinary ability, needs no job offer and no labor
          certification, so you can petition for it yourself.
        </KeepWhole>
      </p>{" "}
      <p>
        <Link href={EB1A_PAGE} className="link inline-flex min-h-11 items-center gap-1 font-semibold">
          <KeepWhole>Green cards you file for yourself, EB-1A among them</KeepWhole> <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
        </Link>
      </p>
    </>
  );
}
