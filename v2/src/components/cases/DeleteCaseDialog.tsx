"use client";

import { CASE_DELETE_WARNING } from "@/lib/cases/deleteWarning";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** The question before one case is deleted, the same on the case's page and in its edit form. */
export function DeleteCaseDialog({ open, isDeleting, caseName, onCancel, onConfirm }: { open: boolean; isDeleting: boolean; caseName: string; onCancel: () => void; onConfirm: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete case</DialogTitle>
          <DialogDescription>
            Delete &quot;<span data-private>{caseName}</span>&quot;? {CASE_DELETE_WARNING}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={isDeleting}>Cancel</Button>
          <Button variant="destructive" onClick={onConfirm} disabled={isDeleting}>{isDeleting ? "Deleting..." : "Delete case"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
