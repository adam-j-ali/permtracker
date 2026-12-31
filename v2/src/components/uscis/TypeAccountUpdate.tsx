"use client";

import { useId, useState } from "react";
import { useMutation } from "convex/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { DateInput } from "@/components/forms/DateInput";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { CodeMeaningLine, CodePick } from "@/components/uscis/CodePick";
import { analytics } from "@/lib/analytics";
import { handleOperationError } from "@/lib/errors";
import { FIELD_SELECT } from "@/lib/fieldBox";
import { toast } from "@/lib/toast";

/**
 * An update the person saw in the case's USCIS account, typed in: the day, and the code when it had one. For anyone who
 * wrote their updates down, or whose account can't be pasted. It lands in the same list as the ones read from the account.
 */
export function TypeAccountUpdate({ caseId, receipts, onDone }: { caseId: Id<"cases">; receipts: readonly { number: string; thing: string }[]; onDone: () => void }) {
  const id = useId();
  const add = useMutation(api.uscisAccountReads.addUpdate);
  const [busy, setBusy] = useState(false);
  const [on, setOn] = useState("");
  const [code, setCode] = useState("");
  const [receipt, setReceipt] = useState(receipts[0]?.number ?? "");
  // A number corrected on the case while this is open: the first one it holds now.
  const picked = receipts.some((r) => r.number === receipt) ? receipt : receipts[0]?.number;
  if (!picked) return null;

  const save = async () => {
    setBusy(true);
    try {
      const r = await add({ caseId, receipt: picked, on, ...(code ? { code } : {}) });
      if (!r.ok) {
        toast.error(r.message);
        return;
      }
      toast.success(r.message);
      analytics.capture("account_update_typed", { coded: code !== "" });
      setOn("");
      setCode("");
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t save that update. Try again." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="w-full basis-full border-2 border-border p-3"
      aria-labelledby={`${id}-h`}
      onSubmit={(ev) => {
        ev.preventDefault();
        void save();
      }}
    >
      <p id={`${id}-h`} className="text-base font-semibold">
        Type an update in
      </p>{" "}
      <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        {receipts.length > 1 ? (
          <div>
            <Label htmlFor={`${id}-for`}>For</Label>
            <select id={`${id}-for`} className={FIELD_SELECT} value={picked} onChange={(ev) => setReceipt(ev.target.value)}>
              {receipts.map((r) => (
                <option key={r.number} value={r.number}>
                  {r.thing}
                </option>
              ))}
            </select>
          </div>
        ) : null}{" "}
        <div>
          <Label htmlFor={`${id}-on`}>Date it showed</Label>
          <DateInput id={`${id}-on`} value={on} onChange={(ev) => setOn(ev.target.value)} className="mt-1.5" required />
        </div>{" "}
        <CodePick id={id} code={code} onChange={(v) => setCode(v ?? "")} hint="2 to 6 letters and digits, starting with a letter." />
      </div>{" "}
      {code.trim() ? <CodeMeaningLine code={code} /> : null}{" "}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="submit" className="min-h-11" disabled={busy || !on} aria-busy={busy}>
          Save update
        </Button>{" "}
        <Button type="button" variant="outline" className="min-h-11" onClick={onDone}>
          Done
        </Button>
      </div>
    </form>
  );
}
