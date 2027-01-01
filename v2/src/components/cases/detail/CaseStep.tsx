"use client";

import { useState, type ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { HERE_CHIP, LegLine, NOW_CHIP, pictureOf, stepChip, StepFrame } from "@/components/timeline/StepLeg";
import type { PlainLeg } from "@/components/timeline/useRoadLegs";
import type { MyCaseField } from "@/lib/myCase/fields";
import { dayCount } from "@/lib/myCase/roadGlance";
import type { Id } from "@convex/_generated/dataModel";
import { daysBetween } from "@convex/lib/time";
import { FieldEditor, Facts } from "./CaseField";

/** A leg's two days are changed on its line; the step's other fields stand under it. */
export function legFields(leg: PlainLeg["leg"] | null, fields: readonly MyCaseField[]): { ends: ReadonlySet<string>; rest: MyCaseField[] } {
  const ends = new Set([leg?.start?.field, leg?.end?.field].filter((name): name is string => !!name && fields.some((f) => f.field === name)));
  return { ends, rest: fields.filter((f) => !ends.has(f.field)) };
}

export interface CaseStepProps {
  /** The panel\'s anchor (stepAnchor). */
  id: string;
  caseId: Id<"cases">;
  /** The reader's own case ("You're here"), or one they keep for someone else. */
  mine: boolean;
  line: PlainLeg;
  fields: readonly MyCaseField[];
  today: string;
  last: boolean;
  /** How often Edit was pressed: each press shows what's still missing too. */
  editing?: number;
  /** The box a field is changed in, where it isn't the road's own (FieldEditor). */
  edit?: (f: MyCaseField, onDone: () => void) => ReactNode;
  /** What the step says of itself, under its facts. */
  children?: ReactNode;
}

/**
 * One step of a case read from its own dates: the days as a leg, pressed to change them, then what's saved and, on the
 * step the case is at or once asked for, a button for each fact still missing.
 */
export function CaseStep({ id, caseId, mine, line, fields, today, last, editing = 0, edit, children }: CaseStepProps) {
  const [open, setOpen] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(editing > 0);
  const [pressed, setPressed] = useState(editing);
  if (pressed !== editing) {
    setPressed(editing);
    setExpanded(true);
  }
  const onDone = () => setOpen(null);
  const box = edit ?? ((f: MyCaseField, done: () => void) => <FieldEditor key={f.field} caseId={caseId} f={f} onDone={done} />);
  // Two steps can be under way at once (an extension filed during a stay): one is where the case is.
  const { color, step, here } = line;
  const { title, state } = step;
  const leg = line.leg.start ? line.leg : null;
  const { ends, rest } = legFields(leg, fields);
  const changing = fields.find((f) => ends.has(f.field) && f.field === open);
  const always = state === "now" || state === "stopped";
  const missing = rest.some((f) => !f.value);
  const listed = always || expanded ? rest : rest.filter((f) => f.value);
  return (
    <StepFrame
      id={id}
      onArrive={() => setExpanded(true)}
      picture={pictureOf(step)}
      color={color}
      title={title}
      Heading="h3"
      chip={{ ...(here && state === "now" ? (mine ? HERE_CHIP : NOW_CHIP) : stepChip(state, fields)), state }}
      ahead={state === "ahead"}
      here={here && state === "now"}
      current={state === "now"}
      last={last}
      gap={step.gap}
    >
      {leg ? <LegLine leg={leg} window={null} color={color} today={today} stopped={state === "stopped"} edit={{ fields: ends, onOpen: setOpen }} /> : null}{" "}
      {changing ? <div className="mt-3 max-w-md">{box(changing, onDone)}</div> : null}{" "}
      <Facts
        caseId={caseId}
        of={title}
        fields={listed}
        open={open}
        onOpen={setOpen}
        onClose={onDone}
        edit={box}
        noteOf={(f) => (f.kind === "date" && f.value && f.value > today ? `in ${dayCount(daysBetween(today, f.value))}` : null)}
        className={leg ? "mt-5" : undefined}
      />{" "}
      {children}{" "}
      {!always && missing ? (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded((x) => !x)} className="link -mb-2 mt-1 inline-flex min-h-11 items-center gap-1.5 text-base font-semibold">
          {expanded ? "Show less" : fields.some((f) => f.value) ? "Add more" : state === "done" ? "Add the dates" : "Add this step"}
          <span className="sr-only">{`: ${title}`}</span>
          <CaretDownIcon className="fold-caret size-4" weight="bold" aria-hidden="true" />
        </button>
      ) : null}
    </StepFrame>
  );
}
