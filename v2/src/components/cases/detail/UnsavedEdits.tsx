"use client";

import { createContext, useCallback, useContext, useEffect, useId, useState, type ReactNode } from "react";

import { UnsavedChangesDialog } from "@/components/ui/unsaved-changes-dialog";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { useAuthContext } from "@/lib/contexts/AuthContext";

const Report = createContext<(id: string, unsaved: boolean) => void>(() => {});

/**
 * One question before a page of small editors loses typed text (a date, a case's name, a note), the same box the case
 * form shows: on signing out, a link to another page and a refresh. Back isn't held: each of these editors is saved and
 * closed many times on one visit, and the held entry would add to the history each time.
 */
export function UnsavedEdits({ children }: { children: ReactNode }) {
  const { isSigningOut } = useAuthContext();
  const [unsaved, setUnsaved] = useState<ReadonlySet<string>>(new Set());
  const report = useCallback((id: string, on: boolean) => {
    setUnsaved((was) => {
      if (was.has(id) === on) return was;
      const next = new Set(was);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const { setDirty, shouldShowDialog, confirmNavigation, cancelNavigation } = useUnsavedChanges({ disabled: isSigningOut, holdBack: false });
  useEffect(() => setDirty(unsaved.size > 0), [unsaved, setDirty]);
  return (
    <Report.Provider value={report}>
      {children}
      <UnsavedChangesDialog open={shouldShowDialog} onStay={cancelNavigation} onLeave={confirmNavigation} />
    </Report.Provider>
  );
}

/** An editor says whether it holds typed text that isn't saved. Does nothing outside UnsavedEdits. */
export function useUnsavedEdit(unsaved: boolean): void {
  const id = useId();
  const report = useContext(Report);
  useEffect(() => {
    report(id, unsaved);
    return () => report(id, false);
  }, [id, unsaved, report]);
}
