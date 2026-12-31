"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { NextCodeLine } from "@/components/uscis/NextCodeLine";
import { RemoveTypedUpdate } from "@/components/uscis/RemoveTypedUpdate";
import { Fold } from "@/components/ui/fold";
import { nextCode } from "@/lib/uscis/nextCodes";
import { shortDate } from "@convex/lib/months";
import { daysBetween, easternDay } from "@convex/lib/time";
import type { AccountUpdateLine } from "@/lib/uscis/accountUpdates";
import { UPDATES_HASH } from "@/lib/notificationPath";
import { deviceStore, keepSeen, lineKey, newLines, readSeen, UPDATES_SEEN_ON } from "@/lib/uscis/updatesSeen";
import { cn } from "@/lib/utils";

/** How many updates show before the rest fold away. */
const SHOWN = 3;

/** "Last read today, Dec 22, 2026.", "Last read 5 days ago, Dec 17, 2026.": whole Eastern days. */
export function lastReadWords(readAt: number, today: string = easternDay()): string {
  const on = easternDay(readAt);
  const days = daysBetween(on, today);
  const ago = days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
  return `Last read ${ago}, ${shortDate(on) ?? on}.`;
}

/**
 * One receipt's updates from the person's own USCIS account, in place on its step: the day, the code and its few words
 * from the one code table, newest first, the newest few open and the rest a press away. A silent update says only that
 * USCIS's timestamp changed.
 */
export function AccountUpdateList({
  thing,
  lines,
  headingAs: H = "h5",
  whose = "your",
  place,
  readAt,
  form,
  receipt,
  className,
}: {
  /** What the receipt is for, as its step names it: "I-485", "Work permit". */
  thing: string;
  lines: readonly AccountUpdateLine[];
  headingAs?: "h3" | "h4" | "h5";
  /** Whose account it is, to the reader: their own, or a client's. */
  whose?: "your" | "the";
  /** The case and step the list sits on, so the updates new since the last look here are marked (updatesSeen.ts). */
  place?: string;
  /** When the account was last read for this receipt. */
  readAt?: number;
  /** The receipt's form: given, what came next for other people after the newest code is folded under the list. */
  form?: string | null;
  /** The receipt they're on: given, an update the person typed in can be taken out again. */
  receipt?: string;
  className?: string;
}) {
  const [all, setAll] = useState(false);
  const id = useId();
  const marked = UPDATES_SEEN_ON ? place : undefined;
  // What was shown last time, read once: the marks stay while the page is open.
  const [seen] = useState(() => (marked ? readSeen(marked, deviceStore()) : null));
  useEffect(() => {
    if (marked && lines.length > 0) keepSeen(marked, lines, deviceStore());
  }, [marked, lines]);
  // A notification about an update lands here once the list has loaded: the first list on the page takes it.
  const section = useRef<HTMLElement>(null);
  const drawn = lines.length > 0;
  useEffect(() => {
    if (drawn && window.location.hash === UPDATES_HASH && document.querySelector("[data-account-updates]") === section.current) {
      section.current?.scrollIntoView({ block: "start" });
    }
  }, [drawn]);
  if (!drawn) return null;
  const shown = all ? lines : lines.slice(0, SHOWN);
  const fresh = newLines(lines, seen);
  const title = `${thing} updates from ${whose} USCIS account`;
  const newestCode = lines.find((l) => l.code)?.code;
  return (
    <section ref={section} data-account-updates="" aria-labelledby={`${id}-h`} className={cn("mt-3 scroll-mt-24", className)}>
      <H id={`${id}-h`} className="text-base font-semibold">
        <KeepWhole>{title}</KeepWhole>
      </H>{" "}
      {readAt ? <p className="text-sm text-muted-foreground">{lastReadWords(readAt)}</p> : null}{" "}
      {fresh.size > 0 ? (
        <p className="mt-1 text-base font-semibold">{`${fresh.size} new since you last looked`}</p>
      ) : null}{" "}
      <ol id={`${id}-list`} aria-label={`${title}, newest first`} className="mt-1 border-t-2 border-border">
        {/* Two silent updates can fall on one day: the place in the list keeps each row its own. */}
        {shown.map((l, i) => (
          <li key={`${i}-${l.on}-${l.code ?? ""}`} className="grid grid-cols-[auto_1fr] gap-x-4 border-b border-border py-2 text-base [&>*]:min-w-0">
            <span className="whitespace-nowrap font-mono tabular-nums">{shortDate(l.on) ?? l.on}</span>{" "}
            <span>
              {l.code ? <span className="font-mono font-bold">{l.code}</span> : null}
              {l.code ? " " : null}
              <span className={l.silent ? "text-muted-foreground" : undefined}>{keepWhole(l.meaning)}</span>
              {fresh.has(lineKey(l)) ? <b className="font-bold">{" "}(new)</b> : null}
              {l.todo ? <span className="mt-1 block font-semibold">{keepWhole(l.todo)}</span> : null}
              {l.typed && receipt ? <RemoveTypedUpdate receipt={receipt} line={l} /> : null}
            </span>
          </li>
        ))}
      </ol>{" "}
      {lines.length > SHOWN ? (
        <button
          type="button"
          aria-expanded={all}
          aria-controls={`${id}-list`}
          onClick={() => setAll((x) => !x)}
          className="link mt-1 inline-flex min-h-11 items-center gap-1 text-base font-semibold"
        >
          <CaretDownIcon aria-hidden="true" weight="bold" className={"fold-caret size-4"} />{" "}
          {all ? `Show the newest ${SHOWN}` : `Show all ${lines.length}`}
        </button>
      ) : null}{" "}
      {form && newestCode && nextCode(form, newestCode) ? (
        <Fold name="next-code" summary={`What came next for others after ${newestCode}`}>
          <NextCodeLine form={form} code={newestCode} className="mb-2" />
        </Fold>
      ) : null}
    </section>
  );
}
