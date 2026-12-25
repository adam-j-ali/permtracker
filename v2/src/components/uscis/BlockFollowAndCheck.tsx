"use client";

/**
 * One box for a receipt block's page: follow it by email, and ask for every number in it to be checked, with one button
 * (BlockFollowForm, blockCheck.ts). `bare` leaves out the card and its heading where the box already sits in one.
 */

import { BlockFollowForm } from "@/components/uscis/BlockFollowForm";
import { useBlockCheck } from "@/components/uscis/blockCheck";
import { CARD_TITLE } from "@/lib/pageTitle";

export function BlockFollowAndCheck({
  block,
  again = false,
  source,
  defaultEmail,
  bare = false,
}: {
  block: string;
  /** Every number is already checked: a new pass is what's offered. */
  again?: boolean;
  source: string;
  defaultEmail?: string;
  bare?: boolean;
}) {
  const check = useBlockCheck(block, again);
  const form = <BlockFollowForm block={block} source={source} defaultEmail={defaultEmail} check={check} />;
  if (bare) return form;
  return (
    <div className="mt-6 max-w-2xl border-2 border-border bg-card p-5 print:hidden">
      <h2 className={CARD_TITLE}>{`Follow ${block}`}</h2>{" "}
      <div className="mt-2">{form}</div>
    </div>
  );
}
