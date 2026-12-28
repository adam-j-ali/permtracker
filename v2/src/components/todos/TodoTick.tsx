"use client";

import { useState, type ReactNode } from "react";
import { useMutation } from "convex/react";
import { CheckCircleIcon, CircleIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { handleOperationError } from "@/lib/errors";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

/** Ticks a to-do off, or back on, in one press; a tick says so with an Undo beside it. */
export function TodoTick({ caseId, noteId, words, done = false, className }: { caseId: string; noteId: string; words: string; done?: boolean; className?: string }): ReactNode {
  const setDone = useMutation(api.todos.setDone);
  const [busy, setBusy] = useState(false);
  const save = async (next: boolean) => {
    setBusy(true);
    try {
      await setDone({ caseId: caseId as Id<"cases">, noteId, done: next });
      if (next) toast.success("To-do done", { action: { label: "Undo", onClick: () => void save(false) } });
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t save that. Try again." });
    } finally {
      setBusy(false);
    }
  };
  const Mark = done ? CheckCircleIcon : CircleIcon;
  return (
    <button
      type="button"
      aria-pressed={done}
      aria-label={`${done ? "Not done" : "Done"}: ${words}`}
      title={done ? "Mark as not done" : "Mark as done"}
      disabled={busy}
      onClick={() => void save(!done)}
      className={cn("flex size-11 shrink-0 items-center justify-center text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-50", className)}
    >
      <Mark aria-hidden="true" weight={done ? "fill" : "regular"} className="size-6" />
    </button>
  );
}
