"use client";

import { useId, useMemo, useState } from "react";

import { SharePicture } from "@/components/tools/SharePicture";
import { CopyButton } from "@/components/ui/copy-button";
import { Switch } from "@/components/ui/switch";
import { analytics } from "@/lib/analytics";
import type { CaseCard } from "@/lib/myCase/caseCards";
import { casesWords, layoutCasesPicture } from "@/lib/myCase/casesPicture";

/**
 * A person's cases as a picture to share or save, and as words to paste. Two choices, both the careful way until they
 * say otherwise about their family: exact days on it, and their family's cases. Loaded when asked for
 * (ShareMyCasesButton), so no page carries the drawing code.
 */
export function ShareMyCases({ cards, today }: { cards: readonly CaseCard[]; today: string }) {
  const id = useId();
  const own = useMemo(() => cards.filter((c) => c.whose === "own"), [cards]);
  const hasFamily = own.length > 0 && own.length < cards.length;
  const [dates, setDates] = useState(true);
  const [family, setFamily] = useState(false);
  const shown = hasFamily && !family ? own : cards;
  const layout = useMemo(() => layoutCasesPicture(shown, today, { dates }), [shown, today, dates]);
  const words = casesWords(shown, today, { dates });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-x-8 gap-y-2">
        <label htmlFor={`${id}-dates`} className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-base font-semibold">
          <Switch id={`${id}-dates`} checked={dates} onCheckedChange={setDates} /> Exact dates
        </label>{" "}
        {hasFamily ? (
          <label htmlFor={`${id}-family`} className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-base font-semibold">
            <Switch id={`${id}-family`} checked={family} onCheckedChange={setFamily} /> My family&apos;s cases
          </label>
        ) : null}
      </div>{" "}
      <SharePicture
        layout={layout}
        alt={words}
        fileName={`permtracker-my-cases-${today}.png`}
        title="My cases"
        what="your cases"
        onShared={(how) => analytics.capture("my_cases_shared", { how, cases: shown.length, dates, family: hasFamily && family })}
      />{" "}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <CopyButton text={words} label="Copy as text" onCopied={() => analytics.capture("my_cases_shared", { how: "text", cases: shown.length, dates, family: hasFamily && family })} />{" "}
        <p className="text-base text-muted-foreground">No name, number or employer is on it.</p>
      </div>
    </div>
  );
}
