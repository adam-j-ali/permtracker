"use client";

import { Fragment, useSyncExternalStore } from "react";
import Link from "next/link";
import { BuildingsIcon, UserIcon } from "@phosphor-icons/react";

import { keepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { PhoneFold } from "@/components/ui/phone-fold";
import { ProgressStrip } from "@/components/ui/progress-strip";
import { browserStore } from "@/lib/caseWatchMemory";
import { H1B_TRANSFER_STEPS, type TransferStep } from "@/lib/h1bTransfer";
import { cn } from "@/lib/utils";

/** The ticked steps, in this browser's own storage and nowhere else: a transfer runs for weeks and people come back. */
const KEY = "pt-h1b-transfer";
const CHANGED = "pt-h1b-transfer-changed";
const IDS = new Set(H1B_TRANSFER_STEPS.map((s) => s.id));
/** What's ticked while the browser refuses storage, so a tick still shows for the visit. */
let held = "";

function read(): string {
  try {
    return browserStore()?.getItem(KEY) ?? held;
  } catch {
    return held;
  }
}
function write(next: string) {
  held = next;
  try {
    browserStore()?.setItem(KEY, next);
  } catch {
    // Storage refused: `held` keeps the ticks for this visit.
  }
  window.dispatchEvent(new Event(CHANGED));
}
function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

const WHO = {
  you: { name: "You", Icon: UserIcon, look: "bg-foreground text-background" },
  employer: { name: "The new employer", Icon: BuildingsIcon, look: "bg-card text-foreground" },
} as const;

/** Who does a step: a filled square with a person, or an open one with a building, told apart without colour. */
function WhoMark({ who }: { who: TransferStep["who"] }) {
  const { Icon, look } = WHO[who];
  return (
    <span aria-hidden="true" className={cn("flex size-7 shrink-0 items-center justify-center border-2 border-foreground", look)}>
      <Icon weight="bold" className="size-4" />
    </span>
  );
}

/**
 * The steps, ticked as they're done. Under 1024px each is one line that opens on a tap, and the box beside it is its own
 * target, so a tick never opens a step and opening one never ticks it. From 1024px up every step stands open in two columns.
 */
export function H1bTransferChecklist() {
  const saved = useSyncExternalStore(subscribe, read, () => "");
  const done = new Set(saved.split(",").filter((id) => IDS.has(id)));
  const toggle = (id: string) => {
    const next = new Set(done);
    if (!next.delete(id)) next.add(id);
    write([...next].join(","));
  };
  const total = H1B_TRANSFER_STEPS.length;
  const share = done.size / total;
  const words = `${done.size} of ${total} done`;
  return (
    <div className="mt-5">
      <ProgressStrip label="Steps done" share={share} done={share} words={words} valueText={words} announce />{" "}
      <ul className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-base" aria-label="Who does each step">
        {(["you", "employer"] as const).map((who) => (
          <Fragment key={who}>
            {" "}
            <li className="flex items-center gap-2">
              <WhoMark who={who} /> {WHO[who].name}
            </li>
          </Fragment>
        ))}
      </ul>{" "}
      <ol className="mt-3 grid grid-cols-1 border-t-2 border-border lg:grid-cols-2 lg:gap-3 lg:border-t-0 [&>*]:min-w-0">
        {H1B_TRANSFER_STEPS.map((s, i) => (
          <Fragment key={s.id}>
            {" "}
            <li className="relative flex items-start gap-1 border-b-2 border-border py-1 text-base leading-relaxed lg:gap-3 lg:border-b-0 lg:bg-tint lg:p-4 lg:last:odd:col-span-full">
              {/* On a computer the title ticks the box too, as nothing there opens. */}
              <label className="-ml-2.5 flex size-11 shrink-0 cursor-pointer items-center justify-center lg:after:absolute lg:after:inset-x-0 lg:after:top-0 lg:after:h-16">
                <input
                  type="checkbox"
                  checked={done.has(s.id)}
                  onChange={() => toggle(s.id)}
                  aria-labelledby={`h1b-step-${s.id}-title`}
                  className="size-6 accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                />
              </label>{" "}
              <PhoneFold
                plain
                until="lg"
                className="min-w-0 flex-1"
                title={
                  <span id={`h1b-step-${s.id}-title`} className="flex min-w-0 flex-1 items-center gap-2.5 lg:items-start">
                    <WhoMark who={s.who} />{" "}
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-soft max-lg:sr-only">{WHO[s.who].name}</span>{" "}
                      <span className="block font-heading text-base font-bold leading-snug lg:text-lg">{keepWhole(`${i + 1}. ${s.title}`)}</span>
                    </span>
                  </span>
                }
              >
                <div className="max-w-3xl max-lg:pb-3">
                  <p className="mt-1">{keepWhole(s.text)}</p>{" "}
                  {s.more ? (
                    <Link href={s.more.href} className="link inline-flex min-h-11 items-center font-bold">
                      {keepWhole(s.more.label)}
                    </Link>
                  ) : null}{" "}
                  <p className="mt-1 text-sm text-muted-foreground">
                    {"Source: "}
                    {s.sources.map((src, n) => (
                      <Fragment key={src.label}>
                        {n > 0 ? "; " : null}
                        <NewTabLink inline href={src.href}>{keepWhole(src.label)}</NewTabLink>
                      </Fragment>
                    ))}
                  </p>
                </div>
              </PhoneFold>
            </li>
          </Fragment>
        ))}
      </ol>
    </div>
  );
}
