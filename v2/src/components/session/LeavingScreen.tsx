"use client";

import { CircleNotchIcon } from "@phosphor-icons/react";
import { useEffect, useRef } from "react";

import { BoldPicture } from "@/components/ui/bold-picture";
import type { SignOutWhy } from "@/lib/auth/signedOut";
import { Z_INDEX } from "@/lib/constants/zIndex";
import { cn } from "@/lib/utils";

/** Signing out, or finding out whether the session is over ("checking"). */
type Leaving = SignOutWhy | "checking";

const WORDS: Record<Leaving, string> = {
  checking: "One moment",
  idle: "Signing you out",
  chosen: "Signing you out",
  deletion: "Signing you out",
  deleted: "Deleting your account",
};

/**
 * The one page between the app and the sign-in page, whichever way somebody leaves. It covers the whole screen, so
 * nothing of the account shows while the session is closed.
 *
 * `className` shows or hides the copy the server sends with every page of the app (src/lib/auth/timeUpBoot.ts), which is
 * already there when a page opens on a session whose time ran out.
 */
export function LeavingScreen({ why, className }: { why: Leaving; className?: string }) {
  const words = useRef<HTMLParagraphElement>(null);
  // The part that had the focus is gone with the app. A copy that isn't showing can't take it.
  useEffect(() => words.current?.focus({ preventScroll: true }), []);
  return (
    <div role="status" aria-busy="true" style={{ zIndex: Z_INDEX.overlay }} className={cn("fixed inset-0 grid place-items-center overflow-y-auto bg-background p-6 text-center", className)}>
      <div className="w-full max-w-xs">
        <BoldPicture name={why === "idle" || why === "checking" ? "wait" : "safe"} framed className="mx-auto w-44" />{" "}
        <p ref={words} tabIndex={-1} className="mt-6 inline-flex items-center gap-2.5 font-heading text-2xl font-bold leading-tight tracking-tight outline-none">
          <CircleNotchIcon aria-hidden="true" weight="bold" className="size-5 animate-spin motion-reduce:animate-none" />
          {WORDS[why]}
        </p>
      </div>
    </div>
  );
}
