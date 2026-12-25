"use client";

import { useId, useState } from "react";
import { SubmitSpinner } from "@/components/ui/submit-spinner";

import { A_NUMBER_MESSAGE, STATE_NUMBER_MESSAGE, readPartialReceipt, receiptProblemLine, receiptReadingLine, type PartialReceipt } from "@/lib/uscis/receipt";
import { BOX_BUTTON, BOX_FIELD, BOX_INPUT, BOX_ROW } from "@/components/search/boxStyle";
import { KeepWhole } from "@/components/ui/keep-whole";
import { RecentSearchesField } from "@/components/search/RecentSearches";
import { cn } from "@/lib/utils";

/**
 * The receipt box on `/uscis-case-status`, as a plain GET form.
 *
 * Same contract as `CaseLookupForm`: `method="get"` puts the receipt in
 * `?receipt=` so a result has an address, and the page works with JavaScript
 * off. The client half does one thing: says the shape is wrong BEFORE a round
 * trip, and says when the thing typed is a DOL number that belongs on the
 * other page. Neither hint blocks submission; the server is the authority.
 *
 * Since Nov 25 2026 it reads the number as it's typed (readPartialReceipt): the office from three letters, the fiscal
 * year and the series as they arrive, the first character that can't belong by its position, a one-tap fix for the
 * usual typos, and an A-number told apart. A strip under the box shows the number in its parts; the line above it
 * says the same in words, for anyone who can't see the strip.
 */

export interface UscisReceiptFormProps {
  defaultValue?: string;
  className?: string;
  /**
   * Whether the page looks the receipt up at USCIS. Without USCIS's API keys
   * it only decodes the number and keeps nothing, so the help line must not
   * promise a stored answer.
   */
  live?: boolean;
  /**
   * The short form for a band at the top of an article (Nov 29 2026): the static help line waits until the person
   * types, so the band stays about as tall as the PERM case box. The reading of a typed number and the consent line
   * always show.
   */
  compact?: boolean;
  /**
   * For a frame on another site: the answer opens in a new tab, so the number never reaches the frame's own address,
   * and no saved receipts are offered there.
   */
  newTab?: boolean;
}

/** A DOL FLAG number: letter, dash, digits. Never a USCIS receipt. */
const DOL_SHAPE = /^[A-Z]-\d/i;

/** The number in its parts as far as it's right, each part padded to its length so what's left shows. */
function segments(r: PartialReceipt): { chars: string; size: number; label: string }[] {
  const good = r.problem ? r.typed.slice(0, r.problem.position - 1) : r.typed;
  const part = (from: number, size: number, label: string) => ({ chars: good.slice(from, from + size), size, label });
  if (r.series === "online") return [part(0, 3, "Office"), part(3, 10, "Online count")];
  const start = [part(0, 3, "Office"), part(3, 2, "Year")];
  if (r.series === "lockbox") return [...start, part(5, 8, "Lockbox count")];
  return [...start, part(5, 3, "Day"), part(8, 5, "Sequence")];
}

export function UscisReceiptForm({ defaultValue = "", className, live = false, compact = false, newTab = false }: UscisReceiptFormProps) {
  const inputId = useId();
  const helpId = useId();
  const consentId = useId();
  const [value, setValue] = useState(defaultValue);
  const [edited, setEdited] = useState(false);

  const typed = value.trim();
  const reading = readPartialReceipt(typed);
  // An A-number written with dashes (A-123-456-789) starts like a DOL number; its eight or nine digits tell it apart
  // (a legacy DOL number has ten), so it's read first.
  const aNumber = edited && typed.length > 0 && reading.otherKind === "a-number";
  const isDol = edited && !aNumber && DOL_SHAPE.test(typed);
  const showReading = edited && typed.length > 0 && !isDol;
  const stateNumber = edited && reading.otherKind === "state";
  const problem = showReading && !aNumber ? receiptProblemLine(reading) : null;
  const malformed = problem !== null || aNumber;

  const input = (
    <input
      id={inputId}
      name="receipt"
      type="text"
      value={value}
      onChange={(e) => {
        setValue(e.target.value);
        setEdited(true);
      }}
      placeholder="EAC3512345678"
      autoComplete="off"
      autoCapitalize="characters"
      spellCheck={false}
      enterKeyHint="search"
      maxLength={20}
      aria-invalid={malformed || undefined}
      aria-describedby={`${helpId} ${consentId}`}
      className={cn(BOX_INPUT, "font-mono tracking-tight")}
    />
  );

  return (
    <form
      method="get"
      action="/uscis-case-status"
      {...(newTab ? { target: "_blank", rel: "noopener" } : {})}
      className={cn("group/form", className)}
    >
      <label
        htmlFor={inputId}
        className="block text-base font-semibold"
      >
        Your USCIS receipt number
      </label>{" "}
      <div className={cn(BOX_ROW, "mt-2")}>
        {newTab ? (
          <div className={BOX_FIELD}>{input}</div>
        ) : (
          /* Signed in, the box offers the receipts on the person's own saved cases; a tap looks one up. Receipts are
             never kept as recent searches, so it offers none of those. */
          <RecentSearchesField
            recent={false}
            own="receipts"
            ownHref={(n) => `/uscis-case-status?receipt=${encodeURIComponent(n)}`}
            className={BOX_FIELD}
          >
            {input}
          </RecentSearchesField>
        )}{" "}
        <button
          type="submit"
          className={BOX_BUTTON}
        >
          {newTab ? null : <SubmitSpinner />}{" "}
          <span>Look it up</span>
        </button>
      </div>{" "}
      {showReading && !aNumber && !stateNumber && reading.typed.length > 0 ? (
        <div aria-hidden="true" className="mt-3 flex flex-wrap gap-2">
          {segments(reading).map((s) => (
            <span key={s.label} className="inline-flex flex-col items-start">
              {" "}
              <span className="border-2 border-border bg-background px-2 py-1 font-mono text-base tracking-[0.2em]">
                {s.chars.padEnd(s.size, "·")}
              </span>{" "}
              <span className="mt-1 text-sm text-muted-foreground">{s.label}</span>
            </span>
          ))}
        </div>
      ) : null}{" "}
      <p id={helpId} className="mt-2 text-sm text-muted-foreground" aria-live="polite">
        {isDol ? (
          <span className="font-bold text-data-warn-ink">
            That&apos;s a Department of Labor number. Submitting takes you to the
            PERM case page, which reads it.
          </span>
        ) : aNumber ? (
          <span className="font-bold text-data-warn-ink">
            <KeepWhole>
              {A_NUMBER_MESSAGE}
            </KeepWhole>
          </span>
        ) : stateNumber ? (
          <span className="font-bold text-data-warn-ink">
            <KeepWhole>{STATE_NUMBER_MESSAGE}</KeepWhole>
          </span>
        ) : problem ? (
          <>
            <span className="font-bold text-data-bad-ink">{problem}</span>{" "}
            {reading.suggestion ? (
              <button
                type="button"
                onClick={() => setValue(reading.suggestion ?? value)}
                className="link inline-flex min-h-11 items-center font-bold"
              >
                Use {reading.suggestion}
              </button>
            ) : (
              <><KeepWhole>{"A receipt number is three letters and ten digits, at the top of the I-797 notice."}</KeepWhole></>
            )}
          </>
        ) : showReading ? (
          <span className="font-bold text-foreground">{receiptReadingLine(reading)}</span>
        ) : compact ? null : live ? (
          <>
            <span className="font-bold text-foreground">Free, and no account needed.</span>{" "}
            <KeepWhole>
              {"It's at the top of every I-797 notice USCIS mailed. The number goes into this page's address so " +
                "you can bookmark or share the result. The receipt number and USCIS's answer are kept for twelve " +
                "months after the last lookup. Nothing about you is kept."}
            </KeepWhole>
          </>
        ) : (
          <>
            <span className="font-bold text-foreground">Free, and no account needed.</span>{" "}
            <KeepWhole>
              {"It's at the top of every I-797 notice USCIS mailed. The number goes into this page's address so " +
                "you can bookmark or share what it encodes."}
            </KeepWhole>
          </>
        )}
      </p>{" "}
      {/* USCIS's Case Status API bars submitting anyone's receipt number without their express consent. */}
      <p id={consentId} className="mt-1 text-sm text-muted-foreground">
        Enter only your own receipt number, or one its owner has asked you to check. By looking it up, you confirm that.
      </p>
    </form>
  );
}
