"use client";

import { CaretRightIcon } from "@phosphor-icons/react";

import { keepWhole } from "@/components/ui/keep-whole";
import type { SectionName, SectionState } from "@/hooks/useSectionState";

/** Whether a form value holds anything: a list counts by its rows, a switch only when it's on, a count above zero. */
export function holdsValue(v: unknown): boolean {
  if (Array.isArray(v)) return v.some(holdsValue);
  if (v && typeof v === "object") return Object.entries(v).some(([k, x]) => k !== "id" && holdsValue(x));
  return v !== undefined && v !== null && v !== "" && v !== false && v !== 0;
}

/**
 * The sections waiting their turn: not reachable yet, not opened, and holding nothing. Only these fold into the "What
 * comes later" line, so a saved date is never out of sight.
 */
export function laterSections(
  stages: readonly SectionName[],
  states: Record<SectionName, SectionState>,
  held: ReadonlySet<SectionName>,
): SectionName[] {
  return stages.filter((s) => !states[s].isEnabled && !states[s].isOpen && !held.has(s));
}

/** One line for the steps still to come, each of which opens its section with one press. */
export function LaterSections({ sections, onOpen }: { sections: readonly { name: SectionName; title: string }[]; onOpen: (name: SectionName) => void }) {
  if (sections.length === 0) return null;
  return (
    <div role="group" aria-label="What comes later" className="flex flex-wrap items-center gap-x-4 gap-y-1 border-2 border-dashed border-input px-4 py-2">
      <span className="font-heading font-bold">What comes later</span>{" "}
      {sections.map((s) => (
        <button key={s.name} type="button" onClick={() => onOpen(s.name)} className="link inline-flex min-h-11 items-center gap-1 text-base">
          {keepWhole(s.title)} <CaretRightIcon className="size-4" weight="bold" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
