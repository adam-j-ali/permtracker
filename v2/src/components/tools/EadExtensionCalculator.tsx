"use client";

import { useId, useMemo, useState } from "react";

import { DateInput } from "@/components/forms/DateInput";
import { Label } from "@/components/ui/label";
import { DateRuler } from "@/components/tools/DateRuler";
import { EAD_CATEGORIES, eadExtension, eadVerdictText } from "@/lib/eadExtension";
import { SelectedInFull } from "@/components/tools/SelectedInFull";
import { KeepWhole } from "@/components/ui/keep-whole";
import { readerToday } from "@/lib/readerToday";
import { FIELD_BOX } from "@/lib/fieldBox";

/** A category as the receipt prints it, "(c)(9)", with its name. */
function categoryLabel(c: { code: string; label: string }): string {
  return `(${c.code.slice(0, 1).toLowerCase()})(${Number(c.code.slice(1))}) ${c.label}`;
}

/**
 * Was my work permit automatically extended, and to when? From the card's
 * date, the renewal receipt's date and the category. The verdict and its words
 * are src/lib/eadExtension.ts's; the page above it quotes the rules.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export function EadExtensionCalculator() {
  const expiresId = useId();
  const receivedId = useId();
  const categoryId = useId();
  const i94Id = useId();
  const [expires, setExpires] = useState("");
  const [received, setReceived] = useState("");
  const [category, setCategory] = useState("C09");
  const chosenCategory = EAD_CATEGORIES.find((c) => c.code === category);
  const [same, setSame] = useState(true);
  const [i94, setI94] = useState("");
  const capsAtI94 = EAD_CATEGORIES.find((c) => c.code === category)?.capsAtI94 ?? false;

  const result = useMemo(() => {
    if (!DATE_RE.test(expires)) return null;
    try {
      const v = eadExtension({
        cardExpires: expires,
        renewalReceived: DATE_RE.test(received) ? received : null,
        category,
        sameCategory: same,
        i94Until: DATE_RE.test(i94) ? i94 : null,
      });
      return { ...eadVerdictText(v, expires), through: v.kind === "extended" ? v.through : null };
    } catch {
      return null;
    }
  }, [expires, received, category, same, i94]);

  return (
    <div className="object p-5 sm:p-8">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        <div>
          <Label htmlFor={expiresId}>&quot;Card Expires&quot; date on the EAD</Label>{" "}
          <DateInput id={expiresId} value={expires} onChange={(e) => setExpires(e.target.value)} className="mt-1.5" />
        </div>{" "}
        <div>
          <Label htmlFor={receivedId}><KeepWhole>{"\"Received Date\" on the renewal's I-797C"}</KeepWhole></Label>{" "}
          <DateInput id={receivedId} value={received} onChange={(e) => setReceived(e.target.value)} className="mt-1.5" />
        </div>{" "}
        <div>
          <Label htmlFor={categoryId}>Category on the receipt</Label>{" "}
          <select
            id={categoryId}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={`mt-1.5 w-full ${FIELD_BOX}`}
          >
            {EAD_CATEGORIES.map((c) => (
              <option key={c.code} value={c.code}>
                {categoryLabel(c)}
              </option>
            ))}
            <option value="OTHER">Another category</option>
          </select>{" "}
          {/* The category names run long ("(c)(9) Pending adjustment of status ..."), and a phone's
              select cuts them at the chevron: the pick is printed whole under it. */}
          <SelectedInFull label={chosenCategory ? categoryLabel(chosenCategory) : undefined} />
        </div>{" "}
        {capsAtI94 ? (
          <div>
            <Label htmlFor={i94Id}><KeepWhole>{"Your I-94's end date"}</KeepWhole></Label>{" "}
            <DateInput id={i94Id} value={i94} onChange={(e) => setI94(e.target.value)} className="mt-1.5" />
          </div>
        ) : null}
      </div>{" "}
      <label className="mt-4 flex min-h-[44px] items-center gap-2 text-base">
        <input type="checkbox" checked={same} onChange={(e) => setSame(e.target.checked)} className="size-5" />
        The renewal is in the same category as the card
      </label>{" "}
      <div className="mt-5 border-t-2 border-border pt-4" aria-live="polite">
        {result ? (
          <>
            <p className={`font-heading text-2xl font-bold ${result.ok ? "" : "text-data-warn-ink"}`}>{result.head}</p>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">{result.body}</p>{" "}
            {result.through ? (
              <DateRuler
                className="mt-5"
                remind="Work permit (EAD)"
                from={expires}
                to={result.through}
                fromLabel="The card expires"
                toLabel="Still valid with the receipt through"
                today={readerToday()}
                emptyHint=""
              />
            ) : null}
          </>
        ) : (
          // Before a date, the answer's own shape: the card's date at one end,
          // the extended date at the other, hatched.
          <DateRuler
            from={null}
            to={null}
            fromLabel="The card expires"
            toLabel="Still valid with the receipt through"
            emptyHint="Enter the card's date"
          />
        )}
      </div>
    </div>
  );
}
