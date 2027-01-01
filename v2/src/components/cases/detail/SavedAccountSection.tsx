"use client";

import { useQuery } from "convex/react";

import { AccountPasteButton } from "@/components/cases/AccountPasteButton";
import { useAccountUpdates } from "@/components/cases/useAccountUpdates";
import { PeopleHere } from "@/components/updates/PeopleHere";
import { AccountUpdateList } from "@/components/uscis/AccountUpdateList";
import { TypeUpdateButton } from "@/components/uscis/TypeUpdateButton";
import { SavedFactAsk } from "@/components/cases/detail/SavedFactAsk";
import { SavedEstimate } from "@/components/uscis/SavedEstimate";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { savedForCase, updatesForCase, withShown } from "@/lib/uscis/accountUpdates";
import { updatesPoint } from "@/lib/uscis/updatesPoint";
import { receiptsOfCase } from "@convex/lib/caseReceipts";

/**
 * A case managed for someone else: what was saved to it from a pasted USCIS account, receipt by receipt (USCIS's
 * estimate, a request for evidence that was open, and the updates), with the way to add newer ones. The person's own
 * road shows the same under each of its steps (MyCaseDetails). Nothing on a case with no USCIS receipt, or while
 * nothing is saved and pasting isn't open.
 */
export function SavedAccountSection({ caseId, caseData, today }: { caseId: Id<"cases">; caseData: Record<string, unknown>; today: string }) {
  const { doors, receipts, loaded } = useAccountUpdates();
  // What a client chose to show the firm (accountForFirm's own rule) counts beside what the firm saved.
  const clients = useQuery(api.clientCaseLinks.accountForFirm, { caseId });
  const held = receiptsOfCase(caseData as Record<string, string | undefined>);
  const point = loaded && clients ? updatesPoint(caseData, updatesForCase(caseData, withShown(receipts, clients.flatMap((c) => c.receipts))), today) : null;
  if ((held.length === 0 && !point) || caseData.isSample === true) return null;
  const saved = savedForCase(caseData, receipts);
  const shown = held.flatMap((r) => (saved[r.field] ? [{ ...r, its: saved[r.field]! }] : []));
  if (shown.length === 0 && !doors.paste && !doors.typed && !point) return null;
  return (
    <section aria-labelledby="saved-account-title" className="object p-4 sm:p-5">
      <h3 id="saved-account-title" className="font-heading text-xl font-bold">
        From the USCIS account
      </h3>{" "}
      {shown.map((r) => (
        <div key={r.field}>
          <SavedEstimate thing={r.form} saved={r.its} today={today} whose="the" />{" "}
          <AccountUpdateList thing={r.form} form={r.form} lines={r.its.lines} readAt={r.its.readAt} receipt={r.receipt} headingAs="h4" whose="the" />
        </div>
      ))}{" "}
      {shown.length === 0 && held.length > 0 ? (
        <p className="mt-2 text-base text-soft">Paste what the client&apos;s USCIS account shows, and the updates, estimate and letters land here.</p>
      ) : null}{" "}
      {shown.length > 0 && caseData.caseBasis !== "asylum" ? <SavedFactAsk uses={["accountUpdates"]} className="mt-3" /> : null}{" "}
      {point ? <PeopleHere point={point} whose="firm" /> : null}{" "}
      <div className="mt-3 flex flex-wrap items-center gap-x-5">
        {doors.paste ? (
          <AccountPasteButton from="case" className="text-base font-semibold">
            {shown.length === 0 ? "Add the updates from USCIS" : "Add newer updates"}
          </AccountPasteButton>
        ) : null}{" "}
        {doors.typed ? <TypeUpdateButton caseId={caseId} receipts={held.map((r) => ({ number: r.receipt, thing: r.form }))} /> : null}
      </div>
    </section>
  );
}
