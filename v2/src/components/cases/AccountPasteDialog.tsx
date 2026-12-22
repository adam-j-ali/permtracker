"use client";

import { useMemo, useState } from "react";

import { PasteResults, pasteHeading } from "@/components/cases/PasteResults";
import { usePasteSave } from "@/components/cases/usePasteSave";
import { AccountFindings } from "@/components/uscis/AccountFindings";
import { AccountInput } from "@/components/uscis/AccountInput";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { easternDay } from "@/lib/time";
import type { PasteSource } from "@/lib/uscis/pastedAnswers";
import { readPaste } from "@/lib/uscis/pastedInput";

/**
 * The account reader inside the app: paste, choose or drop what a USCIS account shows, for one case or many, see what it
 * says, and save it, with where each receipt went said back. The same box, reading and save as the public reader.
 */
export default function AccountPasteDialog({ onClose }: { onClose: () => void }) {
  const today = easternDay();
  const [sources, setSources] = useState<PasteSource[]>([]);
  const reading = useMemo(() => readPaste(sources, today), [sources, today]);
  const save = usePasteSave();
  const { rows, said, busy } = save;
  const canSave = reading.reads.length > 0;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader className="text-left">
          <DialogTitle>{rows ? pasteHeading(rows) : "Add from your USCIS account"}</DialogTitle>{" "}
          <DialogDescription className="text-base">
            {rows
              ? "Each receipt, and the case its updates are on."
              : "Paste it, or choose the files you saved. Several cases at once is fine. It's read here first, and saved only when you press Save."}
          </DialogDescription>
        </DialogHeader>{" "}
        {said ? <p role="alert" className="border-l-4 border-data-warn pl-3 text-base">{said}</p> : null}{" "}
        {rows ? (
          <>
            <div aria-live="polite" data-private>
              <PasteResults save={save} />
            </div>{" "}
            <div className="flex flex-wrap gap-2">
              <Button onClick={onClose}>Done</Button>{" "}
              <Button
                variant="outline"
                onClick={() => {
                  setSources([]);
                  save.reset();
                }}
              >
                Add more
              </Button>
            </div>
          </>
        ) : (
          <>
            <AccountInput
              sources={sources}
              onSources={setSources}
              problems={reading.problems}
              rows={4}
              hint={
                <a href="/uscis-account-reader#get" target="_blank" rel="noopener" className="link inline-flex min-h-11 items-center text-base">
                  How to get it from your USCIS account<span className="sr-only"> (opens in a new tab)</span>
                </a>
              }
            />{" "}
            <div aria-live="polite">
              {reading.found.length > 0 ? <AccountFindings found={reading.found} today={today} /> : null}
            </div>{" "}
            {canSave ? (
              <div className="sticky -bottom-6 -mx-6 -mb-6 border-t-2 border-border bg-card px-6 py-4">
                <Button loading={busy} loadingText="Saving..." onClick={() => void save.saveAllOf(reading.reads)}>
                  {reading.reads.length === 1 ? "Save to my case" : `Save all ${reading.reads.length}`}
                </Button>
              </div>
            ) : null}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
