"use client";

/**
 * "Report a bug" on every signed-in page: a short form that files the report with the support mail, under the
 * account's own address, with the page it was sent from (shown before sending, so nothing goes that the person
 * didn't see). Replies come by email.
 */

import { useState } from "react";
import { usePathname } from "next/navigation";
import { useMutation } from "convex/react";
import { BugIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

export function ReportBugButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button type="button" className={className}>
          <BugIcon className="size-4" aria-hidden="true" />{" "}
          <span className="hover-underline">Report a bug</span>
        </button>
      </DialogTrigger>
      <DialogContent>
        {/* Mounted only while open, so the footer on every page holds no Convex hook. */}
        <ReportBugForm close={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ReportBugForm({ close }: { close: () => void }) {
  const page = usePathname() || "/";
  const report = useMutation(api.contactForm.reportBug);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<{ ok: boolean; message: string } | null>(
    null,
  );

  const send = async () => {
    setBusy(true);
    try {
      const r = await report({ message: text, page });
      setAnswer(r);
      if (r.ok) setText("");
    } catch {
      setAnswer({
        ok: false,
        message: "It didn't send. Try again, or email support@permtracker.app.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Report a bug</DialogTitle>
        <DialogDescription>
          Tell us what went wrong and what you expected. We reply by email.
        </DialogDescription>
      </DialogHeader>
      {answer?.ok ? (
        <p className="text-base" role="status">
          {answer.message}
        </p>
      ) : (
        <>
          <label htmlFor="bug-report-text" className="text-sm font-semibold">
            What went wrong?
          </label>
          <Textarea
            id="bug-report-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            maxLength={4000}
            className="text-base"
          />
          <p className="text-sm text-muted-foreground">
            Sent with the page you&apos;re on:{" "}
            <span className="font-mono">{page}</span>
          </p>
          {answer && !answer.ok ? (
            <p className="text-sm text-destructive" role="alert">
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
          <Button
            className="min-h-11"
            onClick={send}
            disabled={busy || !text.trim()}
          >
            {busy ? "Sending" : "Send report"}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
