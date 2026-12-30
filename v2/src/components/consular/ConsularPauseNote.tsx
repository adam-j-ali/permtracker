import { WarningCircleIcon } from "@phosphor-icons/react/ssr";
import { IntentLink } from "@/components/ui/intent-link";
import type { CSSProperties } from "react";

import { FinePrint } from "@/components/data/FinePrint";
import { PhoneFold } from "@/components/ui/phone-fold";
import { CONSULAR_PAUSE, pauseActive, type ConsularPause } from "@/lib/consular/facts";
import { cn } from "@/lib/utils";
import { longDate } from "@convex/lib/months";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { CARD_TITLE } from "@/lib/pageTitle";

/**
 * The consular interview pause, dated, from the one hand-kept record (scripts/data/consular_facts.json).
 * Nothing renders once the record says interviews have resumed.
 *
 * - `line`: one dated line wherever a green card date appears (the bulletin pages, the green card
 *   line tool, the featured guide, the planner's consulate route). A current priority date is an
 *   interview only once the consulate is scheduling again.
 * - `full`: the consulate pages' panel, with State's sworn words and what others reported, kept apart.
 *
 * On a phone both show the heading and first sentence, the rest in a fold, so the page's own answer
 * stays on the first screens. The rest is written twice, each copy hidden at the other's width.
 */
const FOLD_TITLE = <span className="text-sm font-bold">More about this pause</span>;

/** Links on the warm tint are ink: the lime link ink reads 4.17:1 on it, under AA's 4.5. */
const INK_LINKS = { "--primary-text": "var(--foreground)" } as CSSProperties;

export function ConsularPauseNote({
  variant = "line",
  pause = CONSULAR_PAUSE,
  className,
}: {
  variant?: "line" | "full";
  pause?: ConsularPause;
  className?: string;
}) {
  if (!pauseActive(pause)) return null;
  const checked = longDate(pause.checked);
  if (variant === "line") {
    const rest = (
      <>
        <KeepWhole>{"An I-485 filed inside the US isn't part of this pause."}</KeepWhole>{" "}
        <IntentLink href="/consular-posts" className="link">
          Where each consulate stands
        </IntentLink>{" "}
        <span className="text-sm text-muted-foreground">(checked {checked})</span>
      </>
    );
    return (
      // A block, never a <p>: inside an article the prose rules reach into not-prose parts.
      <div role="note" style={INK_LINKS} className={cn("flex items-start gap-2 border-l-4 border-data-warn-ink bg-soft-warn px-4 py-3 text-base leading-relaxed", className)}>
        <WarningCircleIcon aria-hidden="true" weight="bold" className="mt-1 size-4 shrink-0 text-data-warn-ink" />{" "}
        <div className="min-w-0 flex-1">
          <div>
            <span className="font-bold">Consulate interviews are paused at most posts.</span> State postponed immigrant visa
            interviews worldwide from {pause.sinceLabel}<KeepWhole>{" for new public charge training and has named no end date, so a current date abroad isn't an interview yet."}</KeepWhole>{" "}
            <span className="max-sm:hidden">{rest}</span>
          </div>{" "}
          <PhoneFold phoneOnly title={FOLD_TITLE}>
            <div className="sm:hidden">{rest}</div>
          </PhoneFold>
        </div>
      </div>
    );
  }
  // The summary's first sentence stands on a phone; the others join the fold there.
  const [first, ...others] = pause.summary.split(/(?<=[a-z0-9)]\.)\s+(?=[A-Z])/);
  const later = others.join(" ");
  return (
    // The full panel is the consulate pages' headline answer (interviews paused, since when, State's words).
    <section aria-labelledby="pause-status" style={INK_LINKS} className={cn("border-l-4 border-data-warn-ink bg-soft-warn p-5 sm:p-6", className)} data-answer="">
      <h2 id="pause-status" className={`flex items-center gap-2 ${CARD_TITLE}`}>
        <WarningCircleIcon aria-hidden="true" weight="bold" className="size-5 shrink-0 text-data-warn-ink" /> Interviews paused
        since {pause.sinceLabel}
      </h2>{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed">
        {keepWhole(first ?? "")}{" "}
        {later ? <span className="max-sm:hidden">{keepWhole(later)}</span> : null}
      </p>{" "}
      <PhoneFold phoneOnly title={FOLD_TITLE} className="max-sm:mt-2">
        {later ? <p className="mt-1 text-base leading-relaxed sm:hidden">{keepWhole(later)}</p> : null}{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed">
          How often consular officers have refused visas on public charge grounds, year by year, in State&apos;s own counts:{" "}
          <IntentLink href="/visa-refusals#public-charge" className="link">
            visa refusals by ground
          </IntentLink>
          . Under the pause on 75 countries that ended August 21, 2026:{" "}
          <IntentLink href="/visa-issuances#iv-75" className="link">
            visas to their nationals against everyone else
          </IntentLink>
          .
        </p>{" "}
        <p className="mt-2 text-sm text-muted-foreground">Checked against the sources below on {checked}.</p>{" "}
        {/* Who still gets an interview is for the few it reaches: a fold, beside State's own words. */}
        <FinePrint summary="Second interviews for cases refused under the 75-country pause" className="mt-2">
          <p className="text-base leading-relaxed">{pause.reinterviewsExempt}</p>
        </FinePrint>{" "}
        <FinePrint summary="What State has told the court">
          <ul className="space-y-3">
            {pause.sources.map((s) => (
              <li key={s.url} className="text-base leading-relaxed">
                <q>{s.quote}</q>{" "}
                <a href={s.url} className="link" target="_blank" rel="noopener noreferrer">
                  {keepWhole(s.label)}
                </a>{" "}
              </li>
            ))}
          </ul>
        </FinePrint>{" "}
        {pause.reported.length ? (
          <FinePrint summary="What others have reported (State hasn't confirmed it)">
            <ul className="space-y-2">
              {pause.reported.map((r) => (
                <li key={r.url} className="text-base leading-relaxed">
                  {r.says}{" "}
                  <a href={r.url} className="link" target="_blank" rel="noopener noreferrer">
                    {keepWhole(r.label)}
                  </a>{" "}
                </li>
              ))}
            </ul>
          </FinePrint>
        ) : null}
      </PhoneFold>
    </section>
  );
}
