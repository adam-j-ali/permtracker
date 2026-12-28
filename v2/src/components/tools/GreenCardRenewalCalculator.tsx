"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";

import { DateInput } from "@/components/forms/DateInput";
import { DateRuler } from "@/components/tools/DateRuler";
import { RuleNotes } from "@/components/tools/RuleNotes";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { greenCardRenewalWindow } from "@/lib/perm";
import { readerToday } from "@/lib/readerToday";
import { longDate, weekdayName } from "@convex/lib/months";

/**
 * The first day a green card can be renewed with Form I-90, from the date it expires. A two-year card gets no date
 * here: it's never renewed, and its own page has the 90 days to file the I-751. The rule is greenCardRenewalWindow in
 * convex/lib/perm.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const dated = (iso: string) => `${weekdayName(iso)}, ${longDate(iso)}`;
type Card = "ten" | "two";
const CARDS: readonly { value: Card; label: string }[] = [
  { value: "ten", label: "Ten years" },
  { value: "two", label: "Two years" },
];

export function GreenCardRenewalCalculator() {
  const ids = { expires: useId(), hint: useId(), card: useId() };
  const [card, setCard] = useState<Card>("ten");
  const [expires, setExpires] = useState("");
  const today = useMemo(() => readerToday(), []);

  const r = useMemo(() => {
    if (card === "two" || !DATE_RE.test(expires)) return null;
    try {
      return greenCardRenewalWindow({ cardExpires: expires, today });
    } catch {
      return null;
    }
  }, [card, expires, today]);

  return (
    <div className="object p-5 sm:p-8">
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 [&>*]:min-w-0">
        <fieldset>
          <legend className="text-sm font-medium">The card was issued for</legend>
          <div className="mt-1.5 flex flex-wrap gap-x-6">
            {CARDS.map((c) => (
              <label key={c.value} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-base">
                <input type="radio" name={ids.card} value={c.value} checked={card === c.value} onChange={() => setCard(c.value)} className="size-5 accent-primary" />{" "}
                {c.label}
              </label>
            ))}
          </div>
        </fieldset>{" "}
        {card === "ten" ? (
          <div>
            <Label htmlFor={ids.expires}>Card expires</Label>{" "}
            <DateInput id={ids.expires} value={expires} onChange={(e) => setExpires(e.target.value)} aria-describedby={ids.hint} className="mt-1.5" />{" "}
            <p id={ids.hint} className="mt-1 text-sm text-muted-foreground">
              The date under &ldquo;Card expires&rdquo; on the front of the card.
            </p>
          </div>
        ) : null}
      </div>{" "}
      {card === "ten" ? (
        <DateRuler
          className="mt-6"
          remind="Green card renewal"
          from={r ? r.opens : null}
          to={r ? r.expires : null}
          fromLabel="You can renew from"
          toLabel="Card expires"
          today={today}
          leftWord="until it expires"
          emptyHint="Enter the date the card expires"
        />
      ) : null}{" "}
      <div aria-live="polite">
        {card === "two" ? (
          <p className="mt-4 max-w-2xl text-base leading-relaxed">
            <KeepWhole>
              {"A two-year card isn't renewed with the I-90. If it came through a marriage, you file the I-751 to remove the " +
                "conditions in the 90 days before the card expires. An investor files the I-829 in the same 90 days."}
            </KeepWhole>{" "}
            <Link href="/tools/i751-filing-window" className="link font-semibold">
              <KeepWhole>{"Work out your I-751 filing window"}</KeepWhole>
            </Link>
          </p>
        ) : r ? (
          <p className="mt-4 max-w-2xl text-base leading-relaxed">
            {r.stage === "early" ? (
              <>
                <KeepWhole>{"You can file the I-90 from "}</KeepWhole>
                <b className="font-bold">{dated(r.opens)}</b>
                <KeepWhole>{". USCIS says that an application to renew a card with more than six months left may be denied."}</KeepWhole>
              </>
            ) : r.stage === "open" ? (
              <>
                <KeepWhole>{"You can file the I-90 now. The card expires on "}</KeepWhole>
                <b className="font-bold">{dated(r.expires)}</b>.
              </>
            ) : (
              <>
                {"The card expired on "}
                <b className="font-bold">{dated(r.expires)}</b>
                <KeepWhole>{". You can still file the I-90 now: USCIS takes it for a card that has already expired."}</KeepWhole>
              </>
            )}
          </p>
        ) : null}
      </div>{" "}
      <div className="mt-4">
        <RuleNotes
          items={[
            "8 CFR 264.5(b)(2): a permanent resident applies for a replacement card \"When the existing card will be expiring within six months\".",
            "USCIS, Replace Your Green Card: you must replace the card if it \"is either expired or will expire within the next six months\".",
            "Form I-90 instructions, item 2.f: \"If you use this reason, and your existing card will not expire within six months, your application may be denied.\"",
            "The rule doesn't count the six months in days. This page counts calendar months and gives the first day from which six months reach the card's date.",
            "8 CFR 264.5(d): a conditional resident whose card is expiring applies to have the conditions removed instead.",
          ]}
        />
      </div>
    </div>
  );
}
