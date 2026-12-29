"use client";

import { Fragment, useId, useRef, useState } from "react";
import { ArrowSquareOutIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ACCOUNT_ANSWERS, answerUrl, type AccountAnswer } from "@/lib/uscis/accountAddresses";
import { FORM_PAGES } from "@/lib/uscisForms";
import { EXAMPLE_ONLINE_RECEIPT } from "@/lib/uscis/exampleReceipts";
import { normaliseReceipt, RECEIPT_TEXT_MAX } from "@/lib/uscis/receipt";
import { FIELD_BOX } from "@/lib/fieldBox";

/**
 * The way to a person's own answers at USCIS: their receipt number, one button that opens the case's updates in their
 * own browser, and three smaller ones for its office, USCIS's estimate and its letters. They sign in to USCIS as
 * always, and copy or keep what each page shows. The receipt typed here goes only into the addresses it opens at
 * USCIS, and nothing of it reaches us. They're buttons, never links: analytics tools record the address of a link that
 * leaves a site, and these addresses hold the receipt.
 */
const FORMS = FORM_PAGES.map((p) => p.form).filter((f) => /^[IN]-/.test(f)).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
const MORE = ACCOUNT_ANSWERS.filter((a) => a.kind !== "case");

export function AccountAnswerLinks() {
  const uid = useId();
  const box = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [form, setForm] = useState("I-485");
  const [said, setSaid] = useState<"opened" | "incomplete" | null>(null);
  const receipt = normaliseReceipt(text);
  const open = (kind: AccountAnswer) => {
    if (!receipt) {
      setSaid("incomplete");
      box.current?.focus();
      return;
    }
    window.open(answerUrl(kind, receipt, form), "_blank", "noopener,noreferrer");
    setSaid("opened");
  };
  return (
    <form
      className="ph-no-capture"
      data-ph-no-capture
      noValidate
      aria-label="Open your case at USCIS"
      onSubmit={(e) => {
        e.preventDefault();
        open("case");
      }}
    >
      <Label htmlFor={`${uid}-receipt`} className="text-base font-semibold">
        Your receipt number
      </Label>{" "}
      <input
        ref={box}
        maxLength={RECEIPT_TEXT_MAX}
        id={`${uid}-receipt`}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setSaid(null);
        }}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        aria-invalid={said === "incomplete" || undefined}
        aria-describedby={`${uid}-said ${uid}-note`}
        placeholder={EXAMPLE_ONLINE_RECEIPT}
        className="mt-2 block min-h-12 w-full min-w-0 border-2 border-input bg-card px-3 font-mono text-base uppercase placeholder:normal-case focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />{" "}
      <Button type="submit" size="lg" className="mt-3 min-h-12 w-full text-base">
        Open my case at USCIS
        <ArrowSquareOutIcon className="size-5" weight="bold" aria-label="opens in a new tab" />
      </Button>{" "}
      <p id={`${uid}-said`} role="status" className={said ? "mt-3 border-l-4 border-data-info bg-soft-info px-3 py-2 text-base" : undefined}>
        {said === "incomplete"
          ? `A receipt number is three letters and ten digits, like ${EXAMPLE_ONLINE_RECEIPT}.`
          : said === "opened"
            ? "USCIS opened in a new tab. Select everything on that page, copy it, then come back and paste it in step 2."
            : null}
      </p>{" "}
      <p id={`${uid}-note`} className="mt-3 text-sm text-muted-foreground">
        Sign in to USCIS first, in this browser. Your receipt number goes only to USCIS.
      </p>{" "}
      <fieldset className="mt-4 min-w-0 border-t-2 border-border pt-3">
        <legend className="sr-only">More of what USCIS keeps on this case</legend>
        <p className="text-base font-semibold" aria-hidden="true">
          USCIS keeps more on it
        </p>{" "}
        <ul className="mt-2 grid grid-cols-3 gap-2 [&>*]:min-w-0">
          {MORE.map((a) => (
            <Fragment key={a.kind}>
              <li>
                <Button type="button" variant="outline" title={a.holds} className="min-h-11 w-full px-2 text-base" onClick={() => open(a.kind)}>
                  {a.label}
                  <span className="sr-only">{`: ${a.holds}. Opens USCIS in a new tab`}</span>
                </Button>
              </li>{" "}
            </Fragment>
          ))}
        </ul>{" "}
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <Label htmlFor={`${uid}-form`} className="text-base">
            Time left needs its form
          </Label>{" "}
          <select id={`${uid}-form`} value={form} onChange={(e) => setForm(e.target.value)} className={`h-11 ${FIELD_BOX}`}>
            {FORMS.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>
      </fieldset>
    </form>
  );
}
