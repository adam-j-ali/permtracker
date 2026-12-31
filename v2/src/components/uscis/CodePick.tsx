"use client";

import { useState } from "react";

import { Input } from "@/components/ui/input";
import { keepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { ACCOUNT_CODES, isListedCode } from "@/lib/communityTimeline";
import { FIELD_SELECT } from "@/lib/fieldBox";
import { NOT_LISTED, SOURCE_WORDS, accountCode } from "@/lib/uscis/accountCodes";

const OTHER = "__other";

/** A chosen or typed code's meaning in a line, with where it comes from; a code we don't have yet says so. */
export function CodeMeaningLine({ code }: { code: string }) {
  const info = accountCode(code);
  return (
    <p className="mt-2 text-sm text-muted-foreground" aria-live="polite">
      <span className="font-mono font-bold text-foreground">{code.trim().toUpperCase()}</span>
      {": "}
      {/* An "ours" or "unsaid" short meaning already says so ("(our reading)", "USCIS doesn't say"). */}
      {keepWhole(info ? (info.source === "uscis" ? `${info.short} (${SOURCE_WORDS.uscis})` : info.short) : NOT_LISTED)}
    </p>
  );
}

/**
 * The code an account update showed: a pick from the codes filers name most, "Other" with a box to type it, or none for a
 * silent update. Two cells of the form's own grid; the code's meaning (`CodeMeaningLine`) goes under it.
 */
export function CodePick({ id, code, onChange, hint }: { id: string; code: string; onChange: (code: string | null) => void; hint: string }) {
  const [typing, setTyping] = useState(false);
  const other = typing || (code !== "" && !isListedCode(code.toUpperCase()));
  return (
    <>
      <div>
        <Label htmlFor={`${id}-code`}>Code</Label>
        <select
          id={`${id}-code`}
          className={FIELD_SELECT}
          value={other ? OTHER : code}
          onChange={(ev) => {
            const v = ev.target.value;
            setTyping(v === OTHER);
            onChange(v === OTHER || v === "" ? null : v);
          }}
        >
          <option value="">No code: a silent update</option>
          {ACCOUNT_CODES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
          <option value={OTHER}>Other (type the code)</option>
        </select>
      </div>{" "}
      {other ? (
        <div>
          <Label htmlFor={`${id}-typed`}>Type the code</Label>
          <Input
            id={`${id}-typed`}
            value={code}
            onChange={(ev) => onChange(ev.target.value.toUpperCase().slice(0, 6) || null)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={6}
            className="mt-1.5 font-mono"
            aria-describedby={`${id}-typed-hint`}
          />
          <p id={`${id}-typed-hint`} className="mt-1.5 text-sm text-muted-foreground">
            {hint}
          </p>
        </div>
      ) : null}
    </>
  );
}
