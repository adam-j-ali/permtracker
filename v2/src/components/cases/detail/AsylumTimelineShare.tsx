"use client";

/**
 * "Share your timeline" on a person's own asylum case: they tick what to copy, and the share form (ShareTimeline, the one
 * every timeline uses) opens on those answers for them to check. Nothing is ticked for them, and nothing leaves the page
 * until they press Save there. Shown on the person's own case alone, never on one a case manager keeps: the choice is
 * theirs. Nothing at all while ASYLUM_FROM_CASE_OPEN is off (src/lib/asylumTimelinePrefill.ts).
 */

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { UsersThreeIcon } from "@phosphor-icons/react";

import type { AsylumField } from "@convex/lib/asylumTimeline";
import type { TimelineInput } from "@convex/lib/communityTimeline";
import type { TimelineRoad } from "@convex/lib/timelineShareRoads";
import { LazyShareTimeline } from "@/components/community/ShareTimelineOnTap";
import { Button } from "@/components/ui/button";
import { keepWhole } from "@/components/ui/keep-whole";
import { asylumPicksOf, asylumTimelineFrom, type AsylumPick } from "@/lib/asylumTimelinePrefill";
import { easternDay } from "@/lib/time";

const ROAD: TimelineRoad = { route: null, basis: "asylum" };

export function AsylumTimelineShare({ caseData }: { caseData: Record<string, unknown> }) {
  const picks = useMemo(() => asylumPicksOf(caseData, easternDay()), [caseData]);
  const [ticked, setTicked] = useState<ReadonlySet<AsylumField>>(() => new Set());
  // What was copied into the form, null until they ask for it.
  const [copied, setCopied] = useState<TimelineInput | null>(null);
  const [asked, setAsked] = useState(false);
  const uid = useId();
  const list = useRef<HTMLFieldSetElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    // The button pressed is gone once the form or the list takes its place, so the focus goes to what replaced it.
    if (!moved.current) return;
    moved.current = false;
    if (copied) form.current?.focus();
    else list.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, [copied]);
  if (picks.length === 0 && !copied) return null;

  const all = picks.every((p) => ticked.has(p.field));
  const tick = (p: AsylumPick, on: boolean) => {
    const next = new Set(ticked);
    if (on) next.add(p.field);
    // A pick that rests on this one goes with it.
    else for (const q of picks) if (q === p || q.needs === p.field) next.delete(q.field);
    setTicked(next);
    setAsked(false);
  };
  const show = (answers: TimelineInput | null) => {
    moved.current = true;
    setCopied(answers);
  };
  const aDay = picks.some((p) => ticked.has(p.field) && p.field.endsWith("On"));

  return (
    <section aria-labelledby="case-share-timeline-title" className="detail-card">
      <div className="detail-card-head">
        <h2 id="case-share-timeline-title" className="flex items-center gap-1.5">
          <UsersThreeIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Share your timeline
        </h2>
      </div>{" "}
      <div className="space-y-4 p-4 text-base">
        <p>Share your days for the totals that show how long each asylum step takes. They&apos;re never listed or shown by themselves, and nothing is shared until you press Save.</p>{" "}
        {copied ? (
          <>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => show(null)}>
              Change what&apos;s copied
            </Button>{" "}
            <div ref={form} role="group" aria-label="Check what was copied" tabIndex={-1} className="focus-visible:outline-none">
              <LazyShareTimeline sharePath="/green-card-timelines" shareLabel="the green card timelines" road={ROAD} prefill={copied} />
            </div>
          </>
        ) : (
          <>
            <fieldset ref={list} aria-describedby={asked ? `${uid}-ask` : undefined}>
              <legend className="font-semibold">Tick what to copy from your case</legend>{" "}
              <ul className="mt-2">
                {picks.map((p) => {
                  const waits = p.needs !== undefined && !ticked.has(p.needs);
                  return (
                    <li key={p.field} className="border-b border-border last:border-b-0">
                      <label className="flex min-h-11 items-center gap-3 py-2">
                        <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={ticked.has(p.field)} disabled={waits} onChange={(e) => tick(p, e.target.checked)} />{" "}
                        {/* The answer sits under its name on a phone: beside a long one, the name had no room left. */}
                        <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                          <span>
                            {keepWhole(p.label)}
                            {waits ? <span className="block text-sm text-soft">Tick the decision&apos;s day first</span> : null}
                          </span>{" "}
                          <b className="font-semibold sm:text-right" data-private>
                            {p.said}
                          </b>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>{" "}
            {asked ? (
              <p id={`${uid}-ask`} role="alert" className="font-semibold">
                Tick at least one day to copy.
              </p>
            ) : null}{" "}
            <div className="flex flex-wrap gap-3">
              <Button type="button" className="min-h-11" onClick={() => (aDay ? show(asylumTimelineFrom(picks, ticked)) : setAsked(true))}>
                Fill the form
              </Button>{" "}
              {picks.length > 1 ? (
                <Button type="button" variant="outline" className="min-h-11" onClick={() => { setTicked(new Set(all ? [] : picks.map((p) => p.field))); setAsked(false); }}>
                  {all ? "Untick all" : "Tick all"}
                </Button>
              ) : null}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
