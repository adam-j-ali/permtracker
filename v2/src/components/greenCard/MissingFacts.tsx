"use client";

import { useId, useState } from "react";

import type { Id } from "@convex/_generated/dataModel";
import { FieldInput, useSaveField } from "@/components/cases/detail/CaseField";
import { Button } from "@/components/ui/button";
import type { HomeFact } from "@/lib/greenCard/home";
import type { MyCaseField } from "@/lib/myCase/fields";
import { cn } from "@/lib/utils";

const BOX: Record<HomeFact, { label: string; kind: MyCaseField["kind"] }> = {
  ebCategory: { label: "Your green card category", kind: "category" },
  familyCategory: { label: "Your family category", kind: "choice" },
  countryOfBirth: { label: "Your country of birth", kind: "country" },
};

/** The facts that date the steps ahead, each in the case page's own box, saved to the case with one press. */
export function MissingFacts({ caseId, facts, onSaved }: { caseId: string; facts: readonly HomeFact[]; onSaved: () => void }) {
  const save = useSaveField(caseId as Id<"cases">);
  const id = useId();
  const [picked, setPicked] = useState<Partial<Record<HomeFact, string>>>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const run = async () => {
    const answers = facts.filter((f) => picked[f]);
    if (answers.length === 0) return setNote("Choose one first.");
    setBusy(true);
    setNote(null);
    for (const f of answers) {
      const { error } = await save({ field: f, kind: BOX[f].kind, value: null }, picked[f]!);
      if (error) {
        setBusy(false);
        return setNote(error);
      }
    }
    setBusy(false);
    onSaved();
  };
  return (
    <form
      className="bg-tint px-4 py-4 sm:px-6 sm:py-5"
      data-asks=""
      onSubmit={(e) => {
        e.preventDefault();
        void run();
      }}
    >
      <p className="text-base font-semibold">{facts.length > 1 ? "Add these to see when each step is likely" : "Add this to see when each step is likely"}</p>{" "}
      <div className="mt-3 grid grid-cols-1 gap-4 [&>*]:min-w-0 sm:grid-cols-2">
        {facts.map((f) => (
          <div key={f}>
            <label htmlFor={`${id}-${f}`} className="block text-base">
              {BOX[f].label}
            </label>{" "}
            <div className="mt-1">
              <FieldInput f={{ kind: BOX[f].kind, field: f }} id={`${id}-${f}`} value={picked[f] ?? ""} onChange={(v) => setPicked((p) => ({ ...p, [f]: v }))} describedBy={`${id}-note`} />
            </div>
          </div>
        ))}
      </div>{" "}
      <p id={`${id}-note`} role="status" className={cn("text-base font-semibold text-data-warn-ink", note ? "mt-3" : "sr-only")}>
        {note ?? ""}
      </p>{" "}
      <Button type="submit" loading={busy} className="mt-4 min-h-11">
        Save
      </Button>
    </form>
  );
}
