"use client";

/**
 * Deleting cases from the waiting side's cards without opening each one: Select turns on a checkbox per card, and the
 * bar under them deletes the picked cases after one confirmation. A deleted case can be restored from Settings for
 * 30 days (cases.bulkRemove soft-deletes, as the case manager's list does).
 */

import { createContext, useContext, useState, type ReactNode } from "react";
import { useMutation } from "convex/react";
import { TrashIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { usePublishBottomBar } from "@/hooks/usePublishBottomBar";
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
import { useCaseDeletedToast } from "@/hooks/useCaseDeletedToast";
import { toast } from "@/lib/toast";

type Picking = { on: boolean; picked: ReadonlySet<string>; toggle: (id: string) => void };
const PickingContext = createContext<Picking>({ on: false, picked: new Set(), toggle: () => {} });

export function useSelectToDelete() {
  const [on, setOn] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const stop = () => {
    setOn(false);
    setPicked(new Set());
  };
  return { on, picked, toggle, start: () => setOn(true), stop };
}

export function SelectToDeleteProvider({ value, children }: { value: Picking; children: ReactNode }) {
  return <PickingContext.Provider value={value}>{children}</PickingContext.Provider>;
}

/** The header's switch: "Select" to start, "Cancel" to stop. */
export function SelectToggle({ on, start, stop }: { on: boolean; start: () => void; stop: () => void }) {
  return (
    <Button variant="outline" className="min-h-11" onClick={on ? stop : start} aria-pressed={on}>
      {on ? "Cancel" : "Select"}
    </Button>
  );
}

/**
 * A card's checkbox, shown only while picking: a full-width 44 px row above the card, named for it. Laid over the card's
 * corner it covered the card's "Step 4 of 7" (Dec 20 2026).
 */
export function PickBox({ id, name }: { id: string; name: string }) {
  const { on, picked, toggle } = useContext(PickingContext);
  if (!on) return null;
  const checked = picked.has(id);
  return (
    <label className="mb-2 flex min-h-11 cursor-pointer items-center gap-3 border-2 border-foreground bg-background px-3 text-base font-semibold">
      <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={checked} onChange={() => toggle(id)} />
      <span>{`Select ${name}`}</span>
    </label>
  );
}

/** The bar under the cards while any are picked: how many, and Delete with one confirmation. */
export function DeleteBar({ picked, done }: { picked: ReadonlySet<string>; done: () => void }) {
  // Mounted only once a case is picked, so the cards hold no Convex hook until then.
  return picked.size === 0 ? null : <PickedBar picked={picked} done={done} />;
}

function PickedBar({ picked, done }: { picked: ReadonlySet<string>; done: () => void }) {
  const bulkRemove = useMutation(api.cases.bulkRemove);
  const sayDeleted = useCaseDeletedToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const barRef = usePublishBottomBar<HTMLDivElement>();
  const n = picked.size;
  const word = n === 1 ? "case" : "cases";
  const remove = async () => {
    setBusy(true);
    try {
      const r = await bulkRemove({ ids: [...picked] as Id<"cases">[] });
      sayDeleted(r.deletedIds);
      if (r.failedCount > 0) toast.error(`${r.failedCount} ${r.failedCount === 1 ? "case" : "cases"} didn't delete. Try again.`);
      done();
    } catch {
      toast.error("They didn't delete. Try again.");
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };
  return (
    <div ref={barRef} className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-3 border-2 border-foreground bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <p className="text-base font-semibold">{`${n} ${word} picked`}</p>{" "}
      <Button variant="destructive" className="min-h-11" onClick={() => setAsking(true)}>
        <TrashIcon className="size-4" aria-hidden="true" /> {`Delete ${n} ${word}`}
      </Button>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{`Delete ${n} ${word}?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {`${n === 1 ? "Its" : "Their"} alerts stop. You can restore ${n === 1 ? "it" : "them"} from Settings for 30 days.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Keep</AlertDialogCancel>
            <AlertDialogAction className="min-h-11" onClick={remove} disabled={busy}>
              {busy ? "Deleting" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
