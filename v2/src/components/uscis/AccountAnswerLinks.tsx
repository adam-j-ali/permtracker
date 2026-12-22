"use client";

import { Fragment, useId, useState } from "react";
import { ArrowSquareOutIcon } from "@phosphor-icons/react";

import { Label } from "@/components/ui/label";
import { ACCOUNT_ANSWERS, answerUrl } from "@/lib/uscis/accountAddresses";
import { FORM_PAGES } from "@/lib/uscisForms";
import { EXAMPLE_ONLINE_RECEIPT } from "@/lib/uscis/exampleReceipts";
import { normaliseReceipt } from "@/lib/uscis/receipt";

/**
 * The pages a person's own USCIS account answers at, one for each thing it knows, opened in their own browser: they
 * sign in to USCIS as always, and copy or keep what each page shows. The receipt typed here goes only into the
 * addresses it opens at USCIS, and nothing of it reaches us. They're buttons, never links: analytics tools record the
 * address of a link that leaves a site, and these addresses hold the receipt.
 */
const FORMS = FORM_PAGES.map((p) => p.form).filter((f) => /^[IN]-/.test(f)).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));

export function AccountAnswerLinks() {
  const uid = useId();
  const [text, setText] = useState("");
  const [form, setForm] = useState("I-485");
  const receipt = normaliseReceipt(text);
  return (
    <div className="ph-no-capture" data-ph-no-capture>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_12rem] [&>*]:min-w-0">
        <div>
          <Label htmlFor={`${uid}-receipt`} className="text-base font-semibold">
            Your receipt number
          </Label>{" "}
          <input
            id={`${uid}-receipt`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-describedby={`${uid}-note`}
            placeholder={EXAMPLE_ONLINE_RECEIPT}
            className="mt-2 block min-h-12 w-full min-w-0 border-2 border-input bg-card px-3 font-mono text-base uppercase placeholder:normal-case focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>{" "}
        <div>
          <Label htmlFor={`${uid}-form`} className="text-base font-semibold">
            Its form
          </Label>{" "}
          <select
            id={`${uid}-form`}
            value={form}
            onChange={(e) => setForm(e.target.value)}
            className="mt-2 block min-h-12 w-full min-w-0 border-2 border-input bg-card px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {FORMS.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>
      </div>{" "}
      <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        {ACCOUNT_ANSWERS.map((a) => (
          <Fragment key={a.kind}>
            <li>
              {receipt ? (
                <button
                  type="button"
                  onClick={() => window.open(answerUrl(a.kind, receipt, form), "_blank", "noopener,noreferrer")}
                  className="flex h-full min-h-11 w-full items-start justify-between gap-3 border-2 border-foreground bg-card px-4 py-3 text-left hover:bg-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <span>
                    <span className="block text-base font-semibold">{a.label}</span>{" "}
                    <span className="block text-sm text-soft">{a.holds}</span>
                  </span>{" "}
                  <ArrowSquareOutIcon className="mt-1 size-5 shrink-0" weight="bold" aria-label="Opens USCIS in a new tab" />
                </button>
              ) : (
                <span className="flex h-full min-h-11 flex-col border-2 border-dashed border-border px-4 py-3 text-soft">
                  <span className="block text-base font-semibold">{a.label}</span>{" "}
                  <span className="block text-sm">{a.holds}</span>
                </span>
              )}
            </li>{" "}
          </Fragment>
        ))}
      </ul>{" "}
      <p id={`${uid}-note`} className="mt-3 text-sm text-muted-foreground">
        {text.trim() !== "" && !receipt
          ? `A receipt number is three letters and ten digits, like ${EXAMPLE_ONLINE_RECEIPT}.`
          : "Sign in to USCIS first, in this browser. Each page shows plain text: select all of it and copy, or keep the file if your phone saves one. Your receipt number goes only to USCIS."}
      </p>
    </div>
  );
}
