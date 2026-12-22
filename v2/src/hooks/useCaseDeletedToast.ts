"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { DELETED_CASE_DAYS } from "@convex/lib/deletedCases";
import { captureError } from "@/lib/sentry";
import { pushWithProgress } from "@/lib/navigationProgress";
import { toast } from "@/lib/toast";

/** Long enough to read the message and reach the button. */
const UNDO_MS = 12_000;

const cases = (n: number) => `${n} ${n === 1 ? "case" : "cases"}`;

/**
 * The message after a delete, with Undo. Undo restores each case as Settings' "Recently deleted" does, one at a time:
 * a case comes back under a new id, without its documents, recruitment log or the employer's FEIN, and the message
 * says so. Any that couldn't come back stay in Settings.
 */
export function useCaseDeletedToast(): (ids: Id<"cases">[]) => void {
  const undoDelete = useMutation(api.caseRestore.undoDelete);
  const router = useRouter();

  return useCallback(
    (ids) => {
      const n = ids.length;
      if (n === 0) return;
      const undo = async () => {
        const back: Id<"cases">[] = [];
        let refused: unknown = null;
        for (const caseId of ids) {
          try {
            back.push(await undoDelete({ caseId }));
          } catch (error) {
            refused = error;
            break;
          }
        }
        if (back.length > 0) {
          const [first] = back;
          toast.success(n === 1 ? "Case restored" : `Restored ${cases(back.length)}`, {
            description: "Documents, the recruitment log and an employer’s FEIN don’t come back.",
            ...(back.length === 1 && first
              ? { action: { label: "Open case", onClick: () => pushWithProgress(router, `/cases/${first}`) } }
              : {}),
          });
        }
        if (refused) {
          const said = refused instanceof ConvexError && typeof refused.data === "string" ? refused.data : null;
          if (!said) captureError(refused);
          toast.error(
            n === 1
              ? (said ?? "Couldn’t undo that. Restore the case from Settings, under Recently deleted.")
              : `${cases(n - back.length)} didn’t come back. Restore the rest from Settings, under Recently deleted.`,
          );
        }
      };
      toast.success(n === 1 ? "Case deleted" : `Deleted ${cases(n)}`, {
        description: `You can restore ${n === 1 ? "it" : "them"} from Settings for ${DELETED_CASE_DAYS} days.`,
        duration: UNDO_MS,
        action: { label: "Undo", onClick: () => void undo() },
      });
    },
    [undoDelete, router],
  );
}
