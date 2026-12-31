"use client";

import { useId, useState } from "react";

import { IntentLink } from "@/components/ui/intent-link";
import { keepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { FIELD_BOX } from "@/lib/fieldBox";
import { CASE_STATUS_MARK } from "@/lib/statusTone";

export interface FinderKind {
  name: string;
  tint: keyof typeof CASE_STATUS_MARK;
}

export interface FinderRow {
  title: string;
  /** Which of `kinds` the wording falls in. */
  kind: number;
  means: string;
  todo: string;
  /** Its own page, or its place on this one. */
  href: string;
}

/** How many matching wordings are drawn: past this the reader types another word. */
const SHOWN = 4;

/** The wordings holding every typed word, in the title or the kind's name. */
export function matchStatuses(rows: readonly FinderRow[], kinds: readonly FinderKind[], typed: string): FinderRow[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return rows.filter((r) => {
    const text = `${r.title} ${kinds[r.kind]!.name}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** Type a few words of your status and read what it means. The page's own list is searched in the browser; nothing typed is sent or kept. */
export function StatusFinder({ kinds, rows }: { kinds: readonly FinderKind[]; rows: readonly FinderRow[] }) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const found = matchStatuses(rows, kinds, typed);
  return (
    <div className="object p-5 sm:p-8">
      <Label htmlFor={id} className="font-heading text-2xl font-bold">What does your status say?</Label>{" "}
      <input maxLength={100} id={id} type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Card was mailed" autoComplete="off" className={`mt-3 block w-full ${FIELD_BOX}`} />{" "}
      <div aria-live="polite">
        {typed.trim() && found.length === 0 ? (
          <p className="mt-4 text-base">No wording matches. Try one word, like approved or interview.</p>
        ) : null}{" "}
        {found.length > 0 ? (
          <ul className="mt-4 grid grid-cols-1 gap-3 [&>*]:min-w-0">
            {found.slice(0, SHOWN).map((r) => (
              <li key={r.title} className="border-2 border-border bg-card p-3">
                <p className="font-heading text-lg font-bold leading-snug">
                  <IntentLink href={r.href} className="link">{keepWhole(r.title)}</IntentLink>
                </p>{" "}
                <p className="mt-1 flex items-center gap-2 text-sm font-bold">
                  <span aria-hidden="true" className={`block size-4 shrink-0 border-2 border-foreground ${CASE_STATUS_MARK[kinds[r.kind]!.tint]}`} />{" "}
                  <span>{kinds[r.kind]!.name}</span>
                </p>{" "}
                <p className="mt-2 text-base">{keepWhole(r.means)}</p>{" "}
                <p className="mt-2 text-base text-soft">
                  <b className="text-foreground">What to do:</b> {keepWhole(r.todo)}
                </p>
              </li>
            ))}
          </ul>
        ) : null}{" "}
        {found.length > SHOWN ? <p className="mt-3 text-sm text-muted-foreground">{`${found.length - SHOWN} more match. Type another word.`}</p> : null}
      </div>
    </div>
  );
}
