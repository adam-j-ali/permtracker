"use client";

import { OpenMailbox } from "@/components/ui/open-mailbox";
import { toast } from "@/lib/toast";

const LINK = "relative font-bold text-foreground underline underline-offset-4 after:absolute after:inset-x-0 hover:text-primary-text";
// 44px to tap each, the first upwards and the second downwards: on a phone they're on lines one above the other.
const UP = `${LINK} after:-top-6 after:bottom-0`;
const DOWN = `${LINK} after:top-0 after:-bottom-6`;

/**
 * Under the code box of sign-in, sign-up and the reset: the way to the mailbox, to another code, and to a person. A tab
 * the email itself opened passes no `address`: it has been to the mailbox. Sign-in and sign-up
 * hold the address and the password that got this far, so they send it at once (`asking` while they do). The reset goes
 * back a step, since every request needs its own security check.
 */
export function AnotherCode({ address, onAsk, asking = false }: { address?: string; onAsk: () => void; asking?: boolean }) {
  return (
    <div className="space-y-4">
      {address ? <OpenMailbox address={address} variant="outline" /> : null}{" "}
      <p className="text-base leading-relaxed text-muted-foreground">
        Nothing after five minutes?{" "}
        <button type="button" onClick={() => !asking && onAsk()} aria-disabled={asking || undefined} className={UP}>
          {asking ? "Sending another code..." : "Ask for another code"}
        </button>
        , or write to{" "}
        <a href="mailto:support@permtracker.app" className={DOWN}>
          support@permtracker.app
        </a>
        .
      </p>
    </div>
  );
}

/** A new code voids the one before it, so what's typed goes and the box has the cursor again. */
export function anotherCodeSent() {
  const box = document.querySelector<HTMLInputElement>("#code");
  if (box) box.value = "";
  box?.focus();
  toast.success("Another code is on its way. Only the newest one works.");
}
