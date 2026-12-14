"use client";

/**
 * The account reader's Save to my case, finished in the app: what the person pasted on the public reader waits in this
 * tab (lib/uscis/pastedCarry.ts) until they say yes here, signed in. Each receipt's updates go to their own case that
 * holds it (convex/uscisAccountReads.ts savePaste).
 */
import { useMutation, useQuery } from "convex/react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { api } from "@convex/_generated/api";
import { Button } from "@/components/ui/button";
import type { PastedRead } from "@/lib/uscis/accountReader";
import { carriedPasted, dropPasted } from "@/lib/uscis/pastedCarry";

export function PastedReadsSaver() {
  const params = useSearchParams();
  const open = useQuery(api.uscisAccountReads.pasteSaveIsOpen);
  const save = useMutation(api.uscisAccountReads.savePaste);
  const [reads, setReads] = useState<PastedRead[]>([]);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  useEffect(() => {
    if (params.get("save") === "pasted") setReads(carriedPasted());
  }, [params]);

  if (said) {
    return (
      <p role="status" className="mb-6 border-2 border-border bg-card p-4 text-base">
        {said}
      </p>
    );
  }
  if (reads.length === 0 || open !== true) return null;
  const updates = reads.reduce((n, r) => n + r.updates.length, 0);
  const receipts = `${reads.length} ${reads.length === 1 ? "receipt" : "receipts"}`;

  return (
    <section aria-labelledby="pasted-save" className="mb-6 border-2 border-border bg-card p-5 shadow-hard">
      <h2 id="pasted-save" className="font-heading text-lg font-bold">
        Save what you pasted to your case?
      </h2>{" "}
      <p className="mt-2 text-base text-soft">
        {`${updates} ${updates === 1 ? "update" : "updates"} from ${receipts}: each one's day, form and code, with its receipt number, saved to your own case that holds it, as if you had typed them in.`}
      </p>{" "}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          loading={busy}
          loadingText="Saving..."
          onClick={async () => {
            setBusy(true);
            try {
              const r = await save({ reads });
              dropPasted();
              setSaid(r.ok ? r.message || "Saved to your case." : r.message);
            } catch {
              setSaid("That didn't save. Your pasted updates are still here: try again.");
            } finally {
              setBusy(false);
            }
          }}
        >
          Save to my case
        </Button>{" "}
        <Button
          variant="outline"
          onClick={() => {
            dropPasted();
            setReads([]);
          }}
        >
          Not now
        </Button>
      </div>
    </section>
  );
}
