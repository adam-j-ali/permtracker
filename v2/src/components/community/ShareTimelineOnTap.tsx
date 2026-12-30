"use client";

import { lazy, Suspense, useEffect, useRef, useState, type ComponentProps } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { SHARE_BOX, SHARE_HEADING } from "./shareHeading";
import { kindKey, kindOf } from "./timelineKeys";

const load = () => import("./ShareTimeline");
const ShareTimeline = lazy(() => load().then((m) => ({ default: m.ShareTimeline })));
/** How far below the screen the heading may be when the form's script starts loading. */
const NEAR = "300px";

/** The form's heading before the form is here: shut, or pressed and on its way with the first question's shape under it. */
function Heading({ opening = false, onClick }: { opening?: boolean; onClick?: () => void }) {
  return (
    <div className={SHARE_BOX}>
      <button type="button" aria-expanded={opening} aria-busy={opening || undefined} className={SHARE_HEADING} onClick={onClick} onFocus={() => void load()}>
        <CaretDownIcon className="size-4 shrink-0 fold-caret" weight="bold" aria-hidden="true" /> Add your dates
      </button>
      {opening ? (
        <div role="status" className="max-w-md space-y-4 pt-3 pb-6">
          <span className="sr-only">Opening the form</span>
          <Skeleton variant="line" className="h-4 w-32" />
          <Skeleton variant="line" className="h-6 w-48" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      ) : null}
    </div>
  );
}

/** The share form for a page that opens it from a button of its own: fetched when it's drawn. */
export function LazyShareTimeline(props: ComponentProps<typeof ShareTimeline>) {
  return (
    <Suspense fallback={<p role="status" className="text-base">Opening the form&hellip;</p>}>
      <ShareTimeline {...props} />
    </Suspense>
  );
}

/**
 * The share form where a page is about something else: its heading alone until it's wanted, so the page doesn't carry the
 * form's script (about 50 KB) for the readers who never reach it. The script loads as the heading nears the screen; the form
 * is drawn when the heading is pressed, when the address or a link on the page names it, and for a person this browser saved
 * a timeline for, whose standing shows above the fold.
 */
export function ShareTimelineOnTap({ className, ...form }: Omit<ComponentProps<typeof ShareTimeline>, "id" | "opensOn" | "startsOpen">) {
  const [shown, setShown] = useState<"open" | "folded" | null>(null);
  const kind = kindOf(form.road?.basis);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!box.current || typeof IntersectionObserver === "undefined") return;
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        near.disconnect();
        void load();
      },
      { rootMargin: NEAR },
    );
    near.observe(box.current);
    return () => near.disconnect();
  }, []);
  useEffect(() => {
    const named = (hash: string) => hash === "#share";
    if (named(window.location.hash)) setShown("open");
    else if (kindKey(kind)) setShown("folded");
    const onClick = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest("a") : null;
      if (link && named(link.hash) && link.pathname === window.location.pathname) setShown("open");
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [kind]);
  const pressed = shown === "open";
  if (shown) {
    return (
      <Suspense fallback={<div id="share" className={cn(className)}><Heading opening={pressed} /></div>}>
        <ShareTimeline {...form} startsOpen={pressed} className={className} />
      </Suspense>
    );
  }
  return (
    <div ref={box} id="share" className={cn(className)}>
      <Heading onClick={() => setShown("open")} />
    </div>
  );
}
