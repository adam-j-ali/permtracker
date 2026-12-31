"use client";

import type { ReactNode } from "react";

import { StepBeside, StepPosted } from "@/components/timeline/StepBeside";
import { HERE_CHIP, LegLine, NOW_CHIP, pictureOf, stepChip, StepFrame, StepStops, STEP_CHIP, StepUsualLine } from "@/components/timeline/StepLeg";
import type { PlainLeg, RoadLeg, useRoadLegs } from "@/components/timeline/useRoadLegs";
import { PeopleHere } from "@/components/updates/PeopleHere";
import { AccountUpdateList } from "@/components/uscis/AccountUpdateList";
import type { UpdatesPoint } from "@/lib/uscis/updatesPoint";
import { cn } from "@/lib/utils";

type PaceOnTheWay = ReturnType<typeof useRoadLegs>["paceOnTheWay"];

/** A person's road, a panel a step: its days, when it should end or how it compared, and what happened on the way. */
export function RoadSteps({ legs, paceOnTheWay, today, label, Heading, idOf, editHref = null, noteOf, atPoint = null }: {
  legs: readonly RoadLeg[];
  paceOnTheWay: PaceOnTheWay;
  today: string;
  /** What the list is, to a screen reader. */
  label: string;
  Heading: "h2" | "h3";
  /** Each row's id, where a link goes to one. */
  idOf?: (key: string) => string;
  /** Where the case's details are edited; null for a reader who can't. */
  editHref?: string | null;
  /** What the page says of a step beside its days. */
  noteOf?: (key: string) => ReactNode;
  /** The case set beside people at the same point (updatesPoint), on the step it's at. */
  atPoint?: UpdatesPoint | null;
}) {
  return (
    <ol aria-label={label}>
      {legs.map((l, i) => (
        <LegRow key={l.step.key} point={l.here && l.step.state === "now" ? atPoint : null} id={idOf?.(l.step.key)} l={l} note={noteOf?.(l.step.key)} editHref={editHref} paceOnTheWay={paceOnTheWay} last={i === legs.length - 1} today={today} Heading={Heading} />
      ))}
    </ol>
  );
}

function LegRow({ l, point, note, editHref, paceOnTheWay, last, today, Heading, id }: { l: RoadLeg; point: UpdatesPoint | null; note?: ReactNode; editHref: string | null; paceOnTheWay: PaceOnTheWay; last: boolean; today: string; Heading: "h2" | "h3"; id?: string }) {
  const { step: s, leg, usual, waitsOn, beside, posted, window, here, behind, color } = l;
  const ahead = s.state === "ahead";
  const chip = here && s.state === "now" ? HERE_CHIP : behind ? { ...STEP_CHIP.ahead, word: "No date saved" } : stepChip(s.state, s.events);
  const known = leg.start || usual || waitsOn || beside || posted || leg.ahead.length > 0 || (s.updates ?? []).length > 0 || point !== null;
  return (
    <StepFrame id={id} picture={pictureOf(s)} color={color} title={s.title} Heading={Heading} chip={{ ...chip, state: s.state }} ahead={ahead} here={here && s.state === "now"} current={s.state === "now"} last={last} gap={s.gap}>
      {known ? (
        <>
          {leg.start ? <LegLine leg={leg} window={window} color={color} today={today} stopped={s.state === "stopped"} /> : null}{" "}
          {note}{" "}
          {usual ? <StepUsualLine figure={`Usually ${usual.figure}`} source={usual.source} className={leg.start ? "mt-4" : undefined} /> : null}{" "}
          {waitsOn ? <StepUsualLine figure={waitsOn} source={null} /> : null}{" "}
          {beside ? <StepBeside {...beside} className={leg.start ? "mt-5" : undefined} /> : null}{" "}
          {posted ? <StepPosted c={posted} sinceFiling={leg.start?.date !== posted.filed} officeHref={posted.form === "N-400" ? editHref : null} className={leg.start ? "mt-5" : undefined} /> : null}{" "}
          <StepStops
            leg={leg}
            today={today}
            paceOf={(e) => paceOnTheWay(s, e.field, e.day)}
            className={cn((leg.start || usual || beside || posted) && "mt-5", (beside || posted) && "border-t-2 border-foreground/15 pt-5")}
          />{" "}
          {/* Each receipt's updates from the person's own USCIS account, beside the step's own dates. */}
          {(s.updates ?? []).map((u) => (
            <AccountUpdateList key={u.field} thing={u.thing} lines={u.lines} headingAs={Heading === "h2" ? "h3" : "h4"} className="max-w-lg" />
          ))}{" "}
          {point ? <PeopleHere point={point} headingAs={Heading === "h2" ? "h3" : "h4"} /> : null}
        </>
      ) : null}
    </StepFrame>
  );
}

/** A case the reader keeps for someone else, from its dates alone: the same panels, with what the page says of a step under it. */
export function DatedSteps({ legs, today, label, noteOf, idOf }: { legs: readonly PlainLeg[]; today: string; label: string; noteOf: (key: string) => ReactNode; /** Each row's id, where a link goes to one. */ idOf?: (key: string) => string }) {
  return (
    <ol aria-label={label}>
      {legs.map(({ step: s, leg, color, here }, i) => {
        const now = here && s.state === "now";
        const note = noteOf(s.key);
        return (
          <StepFrame
            key={s.key}
            id={idOf?.(s.key)}
            picture={pictureOf(s)}
            color={color}
            title={s.title}
            Heading="h3"
            chip={{ ...(now ? NOW_CHIP : stepChip(s.state, s.events)), state: s.state }}
            ahead={s.state === "ahead"}
            here={now}
            current={now}
            last={i === legs.length - 1}
            gap={s.gap}
          >
            {leg.start ? <LegLine leg={leg} window={null} color={color} today={today} stopped={s.state === "stopped"} /> : null}{" "}
            <StepStops leg={leg} today={today} className={leg.start ? "mt-5" : undefined} />{" "}
            {note ? <div className={cn(leg.start && "mt-4")}>{note}</div> : null}
          </StepFrame>
        );
      })}
    </ol>
  );
}
