"use client";

import { createContext, useCallback, useContext, useEffect, useId, useState, type ReactNode } from "react";

import { UnsavedChangesDialog } from "@/components/ui/unsaved-changes-dialog";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { useAuthContext } from "@/lib/contexts/AuthContext";

const Report = createContext<(id: string, unsaved: boolean, inTab: boolean) => void>(() => {});
const LeaveTab = createContext<(go: () => void) => void>((go) => go());
const InTab = createContext(false);

/**
 * One question before a page of small editors loses typed text (a date, a case's name, a note), the same box the case
 * form shows: on signing out, a link to another page, a refresh, and a change of tab that would close the editor. Back isn't held: each of these editors is saved and
 * closed many times on one visit, and the held entry would add to the history each time.
 */
export function UnsavedEdits({ children }: { children: ReactNode }) {
  const { isSigningOut } = useAuthContext();
  const [unsaved, setUnsaved] = useState<ReadonlyMap<string, boolean>>(new Map());
  const report = useCallback((id: string, on: boolean, inTab: boolean) => {
    setUnsaved((was) => {
      if (was.has(id) === on) return was;
      const next = new Map(was);
      if (on) next.set(id, inTab);
      else next.delete(id);
      return next;
    });
  }, []);
  const { setDirty, shouldShowDialog, requestNavigation, confirmNavigation, cancelNavigation } = useUnsavedChanges({ disabled: isSigningOut, holdBack: false });
  useEffect(() => setDirty(unsaved.size > 0), [unsaved, setDirty]);
  const inTab = [...unsaved.values()].includes(true);
  const leaveTab = useCallback((go: () => void) => (inTab ? void requestNavigation(go) : go()), [inTab, requestNavigation]);
  return (
    <Report.Provider value={report}>
      <LeaveTab.Provider value={leaveTab}>{children}</LeaveTab.Provider>
      <UnsavedChangesDialog open={shouldShowDialog} onStay={cancelNavigation} onLeave={confirmNavigation} />
    </Report.Provider>
  );
}

/** An editor says whether it holds typed text that isn't saved. Does nothing outside UnsavedEdits. */
export function useUnsavedEdit(unsaved: boolean): void {
  const id = useId();
  const report = useContext(Report);
  const inTab = useContext(InTab);
  useEffect(() => {
    report(id, unsaved, inTab);
    return () => report(id, false, inTab);
  }, [id, unsaved, inTab, report]);
}

/** Around what a change of tab closes: text typed there is lost with the tab, and text typed elsewhere on the page isn't. */
export function ClosesWithTab({ children }: { children: ReactNode }) {
  return <InTab.Provider value>{children}</InTab.Provider>;
}

/** Runs a change of tab, asking first when an editor inside the open tab holds typed text. */
export function useLeaveTab(): (go: () => void) => void {
  return useContext(LeaveTab);
}
