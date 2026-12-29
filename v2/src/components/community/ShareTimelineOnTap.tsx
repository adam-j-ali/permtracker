"use client";

import { useEffect, useState, type ComponentProps } from "react";
import dynamic from "next/dynamic";
import { CaretDownIcon } from "@phosphor-icons/react";

import { cn } from "@/lib/utils";
import { SHARE_BOX, SHARE_HEADING } from "./shareHeading";
import { kindKey, kindOf } from "./timelineKeys";

const load = () => import("./ShareTimeline").then((m) => m.ShareTimeline);
const Closed = ({ onClick }: { onClick?: () => void }) => (
  <div className={SHARE_BOX}>
    <button type="button" aria-expanded="false" className={SHARE_HEADING} onClick={onClick} onPointerEnter={() => void load()} onFocus={() => void load()}>
      <CaretDownIcon className="size-4 shrink-0 fold-caret" weight="bold" aria-hidden="true" /> Add your dates
    </button>
  </div>
);
const ShareTimeline = dynamic(load, { ssr: false, loading: () => <Closed /> });

/**
 * The share form where a page is about something else: its heading alone until it's wanted, so the page doesn't carry the
 * form's script (about 50 KB) for the readers who never open it. It loads when the heading is pressed, when the address or a
 * link on the page names it, and for a person this browser saved a timeline for, whose standing shows above the fold.
 */
export function ShareTimelineOnTap({ className, ...form }: Omit<ComponentProps<typeof ShareTimeline>, "id" | "opensOn" | "startsOpen">) {
  const [shown, setShown] = useState<"open" | "folded" | null>(null);
  const kind = kindOf(form.road?.basis);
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
  if (shown) return <ShareTimeline {...form} startsOpen={shown === "open"} className={className} />;
  return (
    <div id="share" className={cn(className)}>
      {form.progress ? <p className="mb-2 text-sm text-muted-foreground">{form.progress}</p> : null}
      <Closed onClick={() => setShown("open")} />
    </div>
  );
}
