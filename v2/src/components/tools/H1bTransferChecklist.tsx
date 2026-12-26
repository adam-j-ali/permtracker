"use client";

import { Fragment, useSyncExternalStore } from "react";
import Link from "next/link";

import { keepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { browserStore } from "@/lib/caseWatchMemory";
import { H1B_TRANSFER_STEPS } from "@/lib/h1bTransfer";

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

export function H1bTransferChecklist() {
  const saved = useSyncExternalStore(subscribe, read, () => "");
  const done = new Set(saved.split(",").filter((id) => IDS.has(id)));
  const toggle = (id: string) => {
    const next = new Set(done);
    if (!next.delete(id)) next.add(id);
    write([...next].join(","));
  };
  return (
    <div className="mt-5">
      <p className="text-base font-bold" role="status">
        {`${done.size} of ${H1B_TRANSFER_STEPS.length} done`}
      </p>{" "}
      <ol className="mt-3 grid grid-cols-1 gap-3 [&>*]:min-w-0 lg:grid-cols-2">
        {H1B_TRANSFER_STEPS.map((s, i) => (
          <Fragment key={s.id}>
            {" "}
            <li className="bg-tint p-4 text-base leading-relaxed">
              <label className="flex min-h-11 cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={done.has(s.id)}
                  onChange={() => toggle(s.id)}
                  aria-describedby={`h1b-step-${s.id}`}
                  className="mt-1 size-6 shrink-0 accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                />{" "}
                <span>
                  <span className="block text-sm font-bold text-soft">{s.who === "you" ? "You" : "The new employer"}{" "}</span>{" "}
                  <span className="font-heading text-lg font-bold leading-snug">{keepWhole(`${i + 1}. ${s.title}`)}</span>
                </span>
              </label>{" "}
              <p id={`h1b-step-${s.id}`} className="mt-1">{keepWhole(s.text)}</p>{" "}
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
            </li>
          </Fragment>
        ))}
      </ol>
    </div>
  );
}
