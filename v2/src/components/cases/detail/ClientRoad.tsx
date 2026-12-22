"use client";

import { useState, type ReactNode } from "react";

import type { Id } from "@convex/_generated/dataModel";
import { KeepWhole } from "@/components/ui/keep-whole";
import { myCaseRoad, type MyRoadStep } from "@/lib/myCase/road";
import { cn } from "@/lib/utils";
import { FieldEditor, Tile } from "./MyCaseDetails";

const STATE: Record<MyRoadStep["state"], { words: string; cls: string }> = {
  done: { words: "Done", cls: "bg-tint" },
  now: { words: "Now", cls: "bg-foreground text-background" },
  ahead: { words: "Ahead", cls: "border-2 border-input text-muted-foreground" },
  stopped: { words: "Denied", cls: "bg-data-bad text-black" },
};

/**
 * A client's asylum, TPS, DACA, naturalization, O-1, OPT, I-751 or H-4 case on the managing side: its steps in order,
 * each with its receipt number and dates as tiles that open in place. The steps, their fields and their states are the
 * road a person's own case shows (src/lib/myCase/road.ts), without the questions and alerts written to the person.
 */
export function ClientRoad({ caseId, caseData }: { caseId: Id<"cases">; caseData: Record<string, unknown> }): ReactNode {
  const [open, setOpen] = useState<string | null>(null);
  const road = myCaseRoad(caseData);
  const about = road.about.filter((f) => f.field !== "caseBasis" && f.kind !== "path");
  const field = (f: (typeof about)[number]) =>
    open === f.field ? (
      <FieldEditor key={f.field} caseId={caseId} f={f} onDone={() => setOpen(null)} />
    ) : (
      <Tile key={f.field} f={f} onOpen={() => setOpen(f.field)} short={f.kind === "date"} mono={f.kind === "number"} />
    );
  const grid = "mt-3 grid grid-cols-1 gap-2 min-[440px]:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0";
  return (
    <section aria-labelledby="client-road" className="space-y-6">
      <h2 id="client-road" className="font-heading text-xl font-bold">
        The case, step by step
      </h2>{" "}
      {about.length > 0 ? (
        <div className="object p-4 sm:p-5">
          <h3 className="font-heading text-lg font-bold">About the client</h3>{" "}
          <div className={grid}>{about.map(field)}</div>
        </div>
      ) : null}{" "}
      <ol className="space-y-4">
        {road.steps.map((s) => (
          <li key={s.key} className="object p-4 sm:p-5" aria-current={s.state === "now" ? "step" : undefined}>
            <h3 className="flex flex-wrap items-center gap-3 font-heading text-lg font-bold">
              <KeepWhole>{s.title}</KeepWhole>{" "}
              <span className={cn("px-2 py-0.5 font-sans text-sm font-semibold", STATE[s.state].cls)}>{STATE[s.state].words}</span>
            </h3>{" "}
            {s.numbers.length + s.dates.length > 0 ? <div className={grid}>{[...s.numbers, ...s.dates].map(field)}</div> : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
