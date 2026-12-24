"use client";

import { useState } from "react";
import { BugIcon } from "@phosphor-icons/react";

import { FeedbackDialog } from "./FeedbackDialog";

/** "Report a bug" at the foot of every signed-in page: the feedback form with "Something's broken" picked. */
export function ReportBugButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <BugIcon className="size-4" aria-hidden="true" />{" "}
        <span className="hover-underline">Report a bug</span>
      </button>
      <FeedbackDialog open={open} onOpenChange={setOpen} first="broken" />
    </>
  );
}
