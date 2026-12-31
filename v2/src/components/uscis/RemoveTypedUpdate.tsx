"use client";

import { useState } from "react";
import { useMutation } from "convex/react";

import { api } from "@convex/_generated/api";
import type { AccountUpdateLine } from "@convex/lib/uscisAccountUpdates";
import { shortDate } from "@convex/lib/months";
import { handleOperationError } from "@/lib/errors";
import { toast } from "@/lib/toast";

/** Takes an update the person typed in (TypeAccountUpdate) back out of the list. */
export function RemoveTypedUpdate({ receipt, line }: { receipt: string; line: AccountUpdateLine }) {
  const remove = useMutation(api.uscisAccountReads.removeUpdate);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const r = await remove({ receipt, on: line.on, ...(line.code ? { code: line.code } : {}) });
      if (r.ok) toast.success(r.message);
      else toast.error(r.message);
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t remove that update. Try again." });
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" onClick={() => void run()} disabled={busy} className="link flex min-h-11 items-center text-base">
      Remove<span className="sr-only">{` the update of ${shortDate(line.on) ?? line.on}`}</span>
    </button>
  );
}
