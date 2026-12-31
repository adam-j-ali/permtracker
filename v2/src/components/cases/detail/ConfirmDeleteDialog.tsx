"use client";

import type { ComponentProps } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/**
 * The confirmation before something on a case is deleted for good: a real dialog (focus kept inside, Escape closes),
 * held open while the delete runs.
 */
export function ConfirmDeleteDialog({
  open,
  what,
  count = 1,
  deleting,
  onKeep,
  onDelete,
  onCloseAutoFocus,
}: {
  open: boolean;
  /** What's being deleted, inside the title: "note", "document". */
  what: string;
  /** How many of them. */
  count?: number;
  deleting: boolean;
  onKeep: () => void;
  onDelete: () => void;
  onCloseAutoFocus: ComponentProps<typeof AlertDialogContent>["onCloseAutoFocus"];
}) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => (next || deleting ? null : onKeep())}>
      <AlertDialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>{count === 1 ? `Delete this ${what}?` : `Delete these ${count} ${what}s?`}</AlertDialogTitle>
          <AlertDialogDescription>{`${count === 1 ? "It's" : "They're"} deleted for good and can't be brought back.`}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>{count === 1 ? "Keep it" : "Keep them"}</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              onDelete();
            }}
            disabled={deleting}
            aria-busy={deleting}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {deleting ? "Deleting…" : "Delete"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
