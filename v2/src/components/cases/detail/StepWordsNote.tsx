"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { longDate } from "@convex/lib/months";
import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { stepWords } from "@/lib/myCase/stepWords";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";

/**
 * Under the step the case is at when nothing dates it: what it waits on or asks for, and the page that says so
 * (src/lib/myCase/stepWords.ts, the line the home shows). Nothing where the rule has no words.
 */
export function StepWordsNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const words = stepWords(caseData, readerToday(), (d) => longDate(d) ?? d);
  if (!words) return null;
  const { source } = words;
  return (
    <div className={cn("text-base leading-relaxed", className)}>
      <p>
        <KeepWhole>{words.text}</KeepWhole>
      </p>{" "}
      {!source ? null : source.href.startsWith("/") ? (
        <Link href={source.href} className="link inline-flex min-h-11 items-center font-semibold">
          <KeepWhole>{source.words}</KeepWhole>
        </Link>
      ) : (
        <NewTabLink href={source.href} className="min-h-11 font-semibold">
          {source.words}
        </NewTabLink>
      )}
    </div>
  );
}
