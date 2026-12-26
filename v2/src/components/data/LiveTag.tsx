"use client";

import { useSyncExternalStore } from "react";

import { isLive } from "@/lib/live";
import { easternDay } from "@/lib/time";
import { cn } from "@/lib/utils";

/** Asks again each minute and when the page comes back into view, so a tab left open for days loses its tag. */
function subscribe(changed: () => void): () => void {
  const timer = setInterval(changed, 60_000);
  document.addEventListener("visibilitychange", changed);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", changed);
  };
}

/** Whether a read still counts as live by the reader's own clock. The page may have been built a while ago. */
export function useLive(at: number | null | undefined): boolean {
  return useSyncExternalStore(subscribe, () => isLive(at, Date.now()), () => typeof at === "number");
}

/** Whether a read is from today, Eastern, by the reader's own clock: a time alone is only true of today. */
export function useReadToday(at: number | null | undefined): boolean {
  return useSyncExternalStore(subscribe, () => typeof at !== "number" || easternDay(at) === easternDay(Date.now()), () => true);
}

/**
 * "Live", with a red dot, on an ink tag: figures that refresh by themselves, read within the last day. It always goes
 * beside the time they were read (`at`, epoch ms) and draws nothing once that's over a day old. The dot doesn't blink.
 */
export function LiveTag({ at, className }: { at: number | null | undefined; className?: string }) {
  if (!useLive(at)) return null;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap bg-foreground px-1.5 text-sm font-bold leading-5 text-background", className)}>
      <span aria-hidden="true" className="size-2 rounded-full bg-data-bad-on-ink" />
      Live
    </span>
  );
}
