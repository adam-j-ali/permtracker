"use client";

/**
 * A case's fact, changed where it's shown: the pencil beside a value opens its one box in place, checked and saved as
 * the case form saves it (src/lib/cases/factEdit.ts). What DOL or a rule sets (an expiration, a filing window, an RFI's
 * due date) has no pencil. The person's own road has its own boxes (MyCaseDetails).
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { PencilSimpleIcon } from "@phosphor-icons/react";

import type { Id } from "@convex/_generated/dataModel";
import { keepWhole } from "@/components/ui/keep-whole";
import { Spinner } from "@/components/ui/spinner";
import type { FactField } from "@/lib/cases/factEdit";
import { cn } from "@/lib/utils";
import { whenIdle } from "@/lib/whenIdle";

const loadEditor = () => import("./FactEditor").then((m) => m.FactEditor);
/** The box a pencil opens, fetched once the page has settled; a press before it arrives shows the spinner until it does. */
export const FactEditor = dynamic(loadEditor, { ssr: false, loading: () => <Spinner /> });

/** The box a fact takes: a day, a number the client is known by, plain words, dollars a year, whole days, or a choice. */
export type FactKind = "date" | "number" | "text" | "money" | "days" | "yesno" | readonly { value: string; label: string }[];

export interface FactSpec {
  field: FactField;
  label: string;
  kind?: FactKind;
}

export type EditableCase = { _id: Id<"cases"> };

/** Which fact is open, and the focus back on its button once it closes. */
export function useFactEditing() {
  const [open, setOpen] = useState<FactField | null>(null);
  const back = useRef<FactField | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => whenIdle(() => void loadEditor().catch(() => {})), []);
  useEffect(() => {
    if (open || !back.current) return;
    root.current?.querySelector<HTMLElement>(`[data-fact="${back.current}"]`)?.focus();
    back.current = null;
  }, [open]);
  return {
    open,
    root,
    start: (field: FactField) => setOpen(field),
    done: () => {
      back.current = open;
      setOpen(null);
    },
  };
}

/** One cell of a card's field grid, with its pencil. `children` is the value as the card shows it. */
export function Fact({ caseData, field, label, kind = "date", children }: FactSpec & { caseData: EditableCase; children: ReactNode }) {
  const { open, root, start, done } = useFactEditing();
  return (
    <div ref={root} className={cn("field-cell", open && "is-editing")}>
      {open ? (
        <FactEditor caseData={caseData} field={field} label={label} kind={kind} onDone={done} />
      ) : (
        <>
          <div className="fc-label">{keepWhole(label)}</div>{" "}
          <div className="flex min-w-0 items-center justify-between gap-1 max-sm:justify-end">
            {children}{" "}
            <button
              type="button"
              data-fact={field}
              onClick={() => start(field)}
              aria-label={`Edit ${label}`}
              className="-my-2.5 -mr-3 inline-flex size-11 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PencilSimpleIcon aria-hidden="true" className="size-4" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** A card drawn as a picture (a job order's bar, a posting's calendar) lists its facts under it, each a button that opens its box. */
export function FactButtons({ caseData, facts }: { caseData: EditableCase; facts: readonly FactSpec[] }) {
  const { open, root, start, done } = useFactEditing();
  const at = facts.find((f) => f.field === open);
  return (
    <div ref={root} className="relative z-20 mt-3 border-t border-border pt-2">
      {at ? (
        <FactEditor key={at.field} caseData={caseData} {...at} onDone={done} />
      ) : (
        <div className="flex flex-wrap gap-x-4">
          {facts.map((f) => (
            <button key={f.field} type="button" data-fact={f.field} onClick={() => start(f.field)} aria-label={`Edit ${f.label}`} className="link inline-flex min-h-11 items-center gap-1 text-sm font-semibold">
              <PencilSimpleIcon aria-hidden="true" className="size-4" />
              {f.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
