"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RecentSearchesField } from "@/components/search/RecentSearches";
import { sliceFromInput } from "@/lib/uscisSample";
import { rememberReceipt } from "@/lib/yourReceipt";
import { pushWithProgress } from "@/lib/navigationProgress";
import { SubmitSpinner } from "@/components/ui/submit-spinner";
import { RECEIPT_TEXT_MAX } from "@/lib/uscis/receipt";

/** The page a receipt's block is on, or the receipt's own lookup for one no block holds. */
const blockHref = (receipt: string) => {
  const slice = sliceFromInput(receipt);
  return slice ? `/uscis-receipt-blocks/${slice}` : `/uscis-case-status?receipt=${encodeURIComponent(receipt)}`;
};

/**
 * A receipt number or block name in, that block's page out, IOE and service center numbers alike (Nov 29 2026); the first 7
 * to 12 characters of a receipt open that range's own page (Dec 16 2026: "IOE093661" opens the range, no longer its
 * block), a masked ending ("IOE093661XXXX") read as the characters before it. Anything else gets a plain line saying
 * so, and the lookup page for its own status.
 */
export function BlockSearch({ defaultValue = "" }: { defaultValue?: string }) {
  const router = useRouter();
  const id = useId();
  const [value, setValue] = useState(defaultValue);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      className="group/form grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end [&>*]:min-w-0"
      onSubmit={(e) => {
        e.preventDefault();
        const slice = sliceFromInput(value);
        if (!slice) {
          setProblem(
            "That isn't a receipt number or the start of one. Type a whole receipt number, like EAC3512345678, a block, like IOE09366, or a receipt's first 7 to 12 characters.",
          );
          return;
        }
        setProblem(null);
        rememberReceipt(value);
        pushWithProgress(router, `/uscis-receipt-blocks/${slice}`);
      }}
    >
      <div>
        <label htmlFor={id} className="text-base font-bold">
          Your receipt number or block
        </label>{" "}
        {/* Signed in, the box offers the receipts on the person's own saved cases; a tap opens that receipt's block.
            Receipts are never kept as recent searches, so it offers none of those. */}
        <RecentSearchesField recent={false} own="receipts" ownHref={blockHref} className="mt-2">
          <Input
            maxLength={RECEIPT_TEXT_MAX}
            id={id}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="IOE09366"
            autoComplete="off"
            spellCheck={false}
            className="font-mono text-base"
            aria-describedby={problem ? `${id}-problem` : undefined}
          />
        </RecentSearchesField>
      </div>{" "}
      <Button type="submit" className="min-h-11 gap-2">
        <SubmitSpinner />{" "}
        <span>Show the numbers</span>
      </Button>{" "}
      {problem ? (
        <p id={`${id}-problem`} role="status" className="text-base text-data-warn-ink sm:col-span-2">
          {problem}
        </p>
      ) : null}
    </form>
  );
}
