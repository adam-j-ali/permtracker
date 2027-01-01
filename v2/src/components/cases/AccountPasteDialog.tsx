"use client";

import { useMemo, useRef, useState } from "react";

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
  /** Save pressed with nothing read yet: the button is always there, so pressing it says what's missing. */
  const [early, setEarly] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const unread = reading.problems.length > 0;
  // Something read that names no receipt says so at once: it shows on the page, and nothing else says why it can't be saved.
  const why = canSave
    ? null
    : reading.found.length > 0
      ? "This doesn't name a receipt number, so there's no telling which case to save the updates to. Paste the Case updates page, which does."
      : early
        ? unread
          ? "Nothing in the text could be read, so there's nothing to save yet. The note above says why."
          : "Paste what your USCIS account shows, or choose a file, then press Save."
        : null;
  const press = () => {
    if (canSave) return void save.saveAllOf(reading.reads);
    setEarly(true);
    if (unread) box.current?.querySelector("[role=status]")?.scrollIntoView({ block: "center" });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader className="text-left">
          <DialogTitle>{rows ? pasteHeading(rows) : "Add from your USCIS account"}</DialogTitle>{" "}
          <DialogDescription className="text-base">
            {rows
              ? "Each receipt, and the case the updates are on."
              : "Paste the page, or choose the files you saved. Several cases at once is fine. The page is read here first, and saved only when you press Save."}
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
            <div ref={box}>
              <AccountInput
                sources={sources}
                onSources={setSources}
                problems={reading.problems}
                rows={4}
                hint={
                  <a href="/uscis-account-reader#get" target="_blank" rel="noopener" className="link inline-flex min-h-11 items-center text-base">
                    How to get the page from your USCIS account<span className="sr-only"> (opens in a new tab)</span>
                  </a>
                }
              />
            </div>{" "}
            <div aria-live="polite">
              {reading.found.length > 0 ? <AccountFindings found={reading.found} today={today} /> : null}
            </div>{" "}
            <div className="sticky -bottom-6 -mx-6 -mb-6 border-t-2 border-border bg-card px-6 py-4">
              {why ? (
                <p role="alert" className="mb-3 text-base">
                  {why}
                </p>
              ) : null}{" "}
              <Button loading={busy} loadingText="Saving..." onClick={press}>
                {reading.reads.length > 1 ? `Save all ${reading.reads.length}` : "Save to my case"}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
