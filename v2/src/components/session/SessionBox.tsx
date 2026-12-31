"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { BoldPicture } from "@/components/ui/bold-picture";
import { IDLE_SIGN_OUT_MINUTES } from "@/lib/auth/session";
import { BOLD_PICTURES } from "@/lib/boldPictures";
import { Z_INDEX } from "@/lib/constants/zIndex";
import { cn } from "@/lib/utils";

/** The time turns red for the last of it. */
const LAST_SECONDS = 30;
/** Said aloud when they pass; the clock itself is silent. */
const SPOKEN_SECONDS = [60, 30, 10];

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

interface SessionBoxProps {
  /** Seconds until the idle sign-out while its warning shows, or null. */
  secondsLeft: number | null;
  onStay: () => void;
  onSignOut: () => void;
}

/**
 * The warning before an idle sign-out; what comes after it is LeavingScreen. A Radix dialog, so its buttons work when it
 * opens over another dialog. Esc and a press outside it both stay signed in.
 */
export function SessionBox({ secondsLeft: left, onStay, onSignOut }: SessionBoxProps) {
  const stayButton = useRef<HTMLButtonElement>(null);
  const before = useRef<HTMLElement | null>(null);

  // Both pictures are held from the start: with no connection there'd be nothing to load them from later.
  const pictures = useRef<HTMLImageElement[]>([]);
  useEffect(() => {
    pictures.current = (["wait", "safe"] as const).map((name) => {
      const picture = new Image();
      picture.src = BOLD_PICTURES[name].src;
      return picture;
    });
  }, []);

  return (
    <Dialog.Root open={left !== null} onOpenChange={(next) => !next && onStay()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60" style={{ zIndex: Z_INDEX.overlay }} />
        <Dialog.Content
          role="alertdialog"
          style={{ zIndex: Z_INDEX.overlay }}
          className="fixed left-1/2 top-1/2 max-h-[calc(100dvh-1rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto border-2 border-black bg-background shadow-hard-lg outline-none [@media(max-height:500px)]:flex [@media(max-height:500px)]:max-w-2xl"
          onOpenAutoFocus={(e) => {
            before.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            if (!stayButton.current) return;
            e.preventDefault();
            stayButton.current.focus();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            before.current?.focus({ preventScroll: true });
          }}
        >
          <div className="border-b-2 border-black [@media(max-height:500px)]:w-48 [@media(max-height:500px)]:shrink-0 [@media(max-height:500px)]:border-b-0 [@media(max-height:500px)]:border-r-2">
            <BoldPicture name="wait" className="[&_img]:mx-auto [&_img]:w-44 [@media(max-height:500px)]:flex [@media(max-height:500px)]:h-full [@media(max-height:500px)]:items-center" />
          </div>
          <div className="grow space-y-5 p-6 text-center">
            <div className="space-y-2">
              <Dialog.Title className="font-heading text-2xl font-bold leading-tight tracking-tight">
                Still there?
              </Dialog.Title>{" "}
              {left !== null && (
                <>
                  <Dialog.Description asChild>
                    <div className="space-y-3 text-base leading-relaxed text-muted-foreground">
                      <p>
                        You&apos;ll be signed out in{" "}
                        <span
                          className={cn(
                            "block py-1 font-heading text-7xl font-bold leading-none tabular-nums text-foreground",
                            left <= LAST_SECONDS && "text-data-bad-ink",
                          )}
                        >
                          {clock(left)}
                        </span>
                      </p>{" "}
                      <p>We do this after {IDLE_SIGN_OUT_MINUTES} minutes without activity, to keep your cases private.</p>
                    </div>
                  </Dialog.Description>{" "}
                  <span className="sr-only" role="status">
                    {SPOKEN_SECONDS.includes(left) ? `${left} seconds left` : ""}
                  </span>
                </>
              )}
            </div>
            {left !== null && (
              <div className="flex flex-col gap-3 sm:flex-row-reverse">
                <Button ref={stayButton} className="flex-1" onClick={onStay}>
                  Stay signed in
                </Button>{" "}
                <Button variant="outline" className="flex-1" onClick={onSignOut}>
                  Sign out
                </Button>
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
