"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { useMutation } from "convex/react";

import { api } from "@convex/_generated/api";
import { Button } from "@/components/ui/button";
import { ChoiceRadios } from "@/components/ui/choice-radios";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

export type FeedbackKind = "broken" | "idea" | "other";

/** What it is, with the question the box below then asks. */
const KINDS: readonly { value: FeedbackKind; label: string; ask: string }[] = [
  { value: "broken", label: "Something's broken", ask: "What went wrong, and what did you expect?" },
  { value: "idea", label: "An idea", ask: "What would you like to see?" },
  { value: "other", label: "Something else", ask: "What would you like to tell us?" },
];

/**
 * The app's one feedback form, opened by "Give feedback" in the account menu and "Report a bug" in the footer. It
 * files the message with the support mail, under the account's own address, with the page it was sent from (shown
 * before sending, so nothing goes that the person didn't see). Replies come by email.
 */
export function FeedbackDialog({
  open,
  onOpenChange,
  first = "idea",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The choice already made when it opens. */
  first?: FeedbackKind;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Mounted only while open, so the header and footer on every page hold no Convex hook for it. */}
        <FeedbackForm first={first} close={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function FeedbackForm({ first, close }: { first: FeedbackKind; close: () => void }) {
  const page = usePathname() || "/";
  const send = useMutation(api.contactForm.reportBug);
  const [kind, setKind] = useState<FeedbackKind>(first);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<{ ok: boolean; message: string } | null>(null);

  const submit = async () => {
    setBusy(true);
    try {
      setAnswer(await send({ message: text, page, kind }));
    } catch {
      setAnswer({ ok: false, message: "It didn't send. Try again, or email support@permtracker.app." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Give feedback</DialogTitle>
        <DialogDescription>We read everything and reply by email.</DialogDescription>
      </DialogHeader>
      {answer?.ok ? (
        <p className="text-base" role="status">
          {answer.message}
        </p>
      ) : (
        <>
          <div
            onChange={(e) => {
              const picked = KINDS.find((k) => k.value === (e.target as HTMLInputElement).value);
              if (picked) setKind(picked.value);
            }}
          >
            <ChoiceRadios legend="What is it?" name="feedback-kind" options={KINDS} defaultValue={first} />
          </div>
          <label htmlFor="feedback-text" className="text-sm font-semibold">
            {KINDS.find((k) => k.value === kind)!.ask}
          </label>
          <Textarea id="feedback-text" value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={4000} className="text-base" />
          <p className="text-sm text-muted-foreground">
            Sent with the page you&apos;re on: <span className="font-mono">{page}</span>
          </p>
          {answer ? (
            <p className="text-sm text-destructive-text" role="alert">
              {answer.message}
            </p>
          ) : null}
        </>
      )}
      <DialogFooter>
        {answer?.ok ? (
          <Button className="min-h-11" onClick={close}>
            Done
          </Button>
        ) : (
          <Button className="min-h-11" onClick={() => void submit()} disabled={busy || !text.trim()} aria-busy={busy}>
            {busy ? "Sending" : "Send"}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
