"use client";

import type { ReactNode } from "react";

import { ChoiceRow } from "@/components/ui/choice-row";
import { useUrlPatch, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { programFromParam, SEASONAL_PROGRAMS, type SeasonalProgram } from "@/lib/seasonalPrograms";

/**
 * The seasonal board's program picker: all three, H-2A, H-2B or CW-1, with the board's body for the one picked. The
 * choice lives in the address (`?program=h-2b`), so a view can be shared; "all" leaves the address bare. Every
 * program's body is drawn on the server; this part only picks one, so the page's HTML carries the default (all three)
 * and a shared link opens on its own program once the page is running. Inside the page's SearchParamsBoundary, so the
 * prerendered page is the whole board with no parameters.
 */

const LABEL: Readonly<Record<SeasonalProgram, string>> = {
  all: "All three",
  "h-2a": "H-2A",
  "h-2b": "H-2B",
  "cw-1": "CW-1",
};

/**
 * The picked program's part of a later slot of the step layout (the pick, the pictures): no picker of its own, it
 * follows the address the switch above it writes, so every slot shows one program.
 */
export function ProgramShown({ panels }: { panels: Readonly<Record<SeasonalProgram, ReactNode>> }) {
  const params = useUrlSearchParams();
  return <>{panels[programFromParam(params.get("program"))]}</>;
}

export function ProgramSwitch({ panels }: { panels: Readonly<Record<SeasonalProgram, ReactNode>> }) {
  const params = useUrlSearchParams();
  const patch = useUrlPatch();
  const program = programFromParam(params.get("program"));
  return (
    <div>
      <ChoiceRow
        label="Which program"
        labelClassName="block font-heading text-base font-bold"
        options={SEASONAL_PROGRAMS.map((p) => ({ value: p, label: LABEL[p] }))}
        value={program}
        onChange={(p) => patch({ program: p === "all" ? null : p })}
      />{" "}
      <div className="mt-6 space-y-10">{panels[program]}</div>
    </div>
  );
}
