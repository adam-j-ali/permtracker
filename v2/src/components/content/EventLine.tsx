import { Fragment, type ReactNode } from "react";

import { ArticleFigure, TINT_ICON } from "@/components/content/ArticleFigure";
import { keepWhole } from "@/components/ui/keep-whole";
import { CASE_STATUS_MARK, type CaseStatusTint } from "@/lib/statusTone";
import { cn } from "@/lib/utils";

export interface LineEvent {
  when: string;
  what: ReactNode;
  /** What it did for the reader: one of the tints in `kinds`. */
  tint: CaseStatusTint;
  /** Where it's on record. */
  source?: ReactNode;
}

/** One event's square on the line, or in the key: its colour and its icon. */
function Mark({ tint, className }: { tint: CaseStatusTint; className?: string }) {
  const Icon = TINT_ICON[tint];
  return (
    <span aria-hidden="true" className={cn("grid size-7 shrink-0 place-items-center border-2 border-foreground", tint === "flat" ? "text-foreground" : "text-black", CASE_STATUS_MARK[tint], className)}>
      <Icon weight="bold" className="size-4" />
    </span>
  );
}

/** Dated events in order down one line, each marked by what it did for the reader, with a key above. */
export function EventLine({ events, kinds, title, note }: { events: readonly LineEvent[]; /** What each colour says. */ kinds: readonly { tint: CaseStatusTint; means: string }[]; title?: string; note?: ReactNode }) {
  const means = (tint: CaseStatusTint) => kinds.find((k) => k.tint === tint)?.means;
  return (
    <ArticleFigure title={title} note={note}>
      <ul aria-label="What each mark says" className="mb-5 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
        {kinds.map((k) => (
          <li key={k.tint} className="flex items-center gap-2">
            <Mark tint={k.tint} /> {keepWhole(k.means)}{" "}
          </li>
        ))}
      </ul>{" "}
      <ol>
        {events.map((e, i) => (
          <Fragment key={`${e.when}-${i}`}>
            <li className="relative pb-5 pl-11 last:pb-0">
              {i < events.length - 1 ? <span aria-hidden="true" className="absolute bottom-0 left-[0.8125rem] top-3 w-0.5 bg-foreground" /> : null}
              <Mark tint={e.tint} className="absolute left-0 top-0" />
              <p className="font-heading text-base font-bold leading-snug">
                {e.when} <span className="sr-only">{means(e.tint)}</span>
              </p>{" "}
              <p className="mt-0.5 text-base leading-snug">{keepWhole(e.what)}</p>{" "}
              {e.source ? <p className="mt-0.5 text-sm leading-snug text-muted-foreground">{keepWhole(e.source)}</p> : null}
            </li>{" "}
          </Fragment>
        ))}
      </ol>
    </ArticleFigure>
  );
}
