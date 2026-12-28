"use client";

import { useId, useState } from "react";

import { CaseAlertForm } from "@/components/tools/CaseAlertForm";
import { normaliseFlagCaseNumber } from "@/lib/flagCaseNumber";
import { cn } from "@/lib/utils";
import { CASE_NUMBER_TEXT_MAX } from "@/lib/tidyCaseNumber";

/**
 * The email alert on a page about a whole program, where no case has been looked up yet: the reader types their own
 * number, and once it's whole the same form a lookup offers (CaseAlertForm) opens under it. It takes any DOL number,
 * whichever program's page it sits on.
 */

/** A number is whole at its last block's six digits (seven on an old LCA), so the form never opens on half of one. */
const WHOLE = /-\d{6,7}$/;

export function TypedCaseAlert({
  title,
  example,
  source,
  className,
}: {
  title: string;
  /** A made-up number in the shape this page's readers hold. */
  example: string;
  source: string;
  className?: string;
}) {
  const id = useId();
  const noteId = useId();
  const [text, setText] = useState("");
  const [left, setLeft] = useState(false);
  const read = normaliseFlagCaseNumber(text);
  const found = read && WHOLE.test(read.caseNumber) ? read : null;
  const unread = left && text.trim() !== "" && !found;

  return (
    <div className={cn("print:hidden", className)}>
      <label htmlFor={id} className="block font-heading text-lg font-bold leading-snug text-foreground">
        {title}
      </label>{" "}
      <p id={noteId} role="status" className={cn("mt-1 text-base leading-relaxed", unread ? "font-semibold text-data-warn-ink" : "text-soft")}>
        {unread ? `That isn't a whole DOL case number. One looks like ${example}.` : "Type its case number to start."}
      </p>{" "}
      <input
        maxLength={CASE_NUMBER_TEXT_MAX}
        id={id}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setLeft(false);
        }}
        onBlur={() => setLeft(true)}
        placeholder={example}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        aria-describedby={noteId}
        aria-invalid={unread ? true : undefined}
        className="mt-3 h-12 w-full min-w-0 max-w-md border-2 border-foreground bg-card px-3 font-mono text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      />
      {found ? (
        <CaseAlertForm key={found.caseNumber} caseNumber={found.caseNumber} program={found.program} source={source} className="mt-5 border-t-2 border-border pt-5" />
      ) : null}
    </div>
  );
}
