"use client";

import { useId, useState } from "react";
import { useMutation } from "convex/react";
import { PencilSimpleIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { useUnsavedEdit } from "@/components/cases/detail/UnsavedEdits";
import { ROAD_NAME_MAX } from "@/lib/caseRoadView";
import { cn } from "@/lib/utils";

/**
 * Naming the person's own case, in place under its title: the name they give it ("Mom's green card") shows wherever
 * the case is named (roadNameOf: the cases cards, the home's map, the Monday email, Telegram). Saving it empty gives
 * back the app's own name. The same look as the case page's other in-place edits (MyCaseDetails).
 */
export function CaseNameEditor({ caseId, name }: { caseId: Id<"cases">; name: string | null }) {
  const update = useMutation(api.cases.update);
  const inputId = useId();
  const noteId = useId();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name ?? "");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useUnsavedEdit(editing && draft !== (name ?? ""));

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          setDraft(name ?? "");
          setNote(null);
          setEditing(true);
        }}
        className="link mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold"
      >
        <PencilSimpleIcon aria-hidden="true" className="size-4" />
        {name ? "Rename" : "Name this case"}
      </button>
    );
  }

  const run = async (value: string | null) => {
    setBusy(true);
    try {
      await update({ id: caseId, roadName: value === null || value.trim() === "" ? null : value });
      setEditing(false);
    } catch {
      setNote("That name didn't save. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="mt-3 max-w-md border-2 border-foreground bg-card p-4"
      onKeyDown={(e) => {
        if (e.key === "Escape") setEditing(false);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        void run(draft);
      }}
    >
      <label htmlFor={inputId} className="block text-sm font-semibold">
        Name this case
      </label>{" "}
      <input
        id={inputId}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        maxLength={ROAD_NAME_MAX}
        placeholder="Like Mom's case"
        aria-describedby={noteId}
        autoFocus
        data-private
        className="mt-1 min-h-11 w-full min-w-0 border-2 border-foreground bg-background px-3 text-base"
      />{" "}
      <p id={noteId} role="status" className={cn("text-sm font-semibold text-data-warn-ink", note ? "mt-2" : "sr-only")}>
        {note ?? ""}
      </p>{" "}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" loading={busy} className="min-h-11">
          Save
        </Button>{" "}
        <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => setEditing(false)} disabled={busy}>
          Cancel
        </Button>{" "}
        {name ? (
          <Button type="button" variant="ghost" size="sm" className="ml-auto min-h-11" onClick={() => void run(null)} disabled={busy}>
            Use the app&apos;s name
          </Button>
        ) : null}
      </div>
    </form>
  );
}
