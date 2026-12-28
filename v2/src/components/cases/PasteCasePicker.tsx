"use client";

import { shownWorker } from "@convex/lib/caseLabel";
import { useId, useState } from "react";
import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { Label } from "@/components/ui/label";
import { keepWhole } from "@/components/ui/keep-whole";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";

const SHOWN = 6;

/** Which of the account's cases a receipt belongs to: type a client, an employer or a number, and press the case. */
export function PasteCasePicker({ form, busy, onPick }: { form: string | null; busy: boolean; onPick: (caseId: Id<"cases">) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const q = text.trim();
  const found = useQuery(api.cases.listFiltered, q.length >= 2 ? { searchQuery: q, pageSize: SHOWN, page: 1 } : "skip");
  return (
    <div className="mt-3 max-w-xl" data-private>
      <Label htmlFor={id} className="text-base">
        {keepWhole(`Which case is this ${form ?? "receipt"} for?`)}
      </Label>{" "}
      <input
        maxLength={SEARCH_TEXT_MAX}
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        autoComplete="off"
        spellCheck={false}
        placeholder="A client, an employer or a case number"
        className="mt-2 block min-h-12 w-full min-w-0 border-2 border-input bg-card px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />{" "}
      <div role="status" aria-live="polite">
        {q.length >= 2 && found && found.cases.length === 0 ? <p className="mt-2 text-base text-soft">No case matches that.</p> : null}
      </div>{" "}
      {found && found.cases.length > 0 ? (
        <ul className="mt-2 grid grid-cols-1 gap-2 [&>*]:min-w-0" aria-label="Cases that match">
          {found.cases.map((c) => (
            <li key={c._id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => onPick(c._id)}
                className="flex min-h-11 w-full flex-col items-start border-2 border-border bg-card px-3 py-2 text-left hover:bg-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              >
                <span className="text-base font-semibold">{shownWorker(c.beneficiaryIdentifier) || c.employerName}</span>{" "}
                <span className="text-sm text-soft">{[c.beneficiaryIdentifier ? c.employerName : null, c.positionTitle].filter(Boolean).join(", ")}</span>
              </button>{" "}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
