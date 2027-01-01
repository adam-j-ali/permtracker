"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { IdentificationCardIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { shortDate } from "@convex/lib/months";
import { checkedLabel } from "@convex/lib/time";
import { AccountPasteButton } from "@/components/cases/AccountPasteButton";
import { BoldPicture } from "@/components/ui/bold-picture";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { codeWithMeaning } from "@/lib/uscis/accountCodes";
import { CARD_TITLE } from "@/lib/pageTitle";

/**
 * What the Chrome extension read from the person's own USCIS account, and when (convex/uscisAccountReads.ts): shown
 * once reading is open and they've turned it on or it saved something, with Turn off and Delete what it saved.
 */
export default function UscisReadingSection() {
  const mine = useQuery(api.uscisAccountReads.mine, {});
  const turnOff = useMutation(api.uscisAccountReads.turnOffMine);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // What was saved is always here to see and delete, whether it came from the reader or the extension.
  if (!mine || (!mine.on && mine.reads.length === 0)) return null;

  async function off(deleteSaved: boolean) {
    setBusy(true);
    try {
      setMessage((await turnOff({ deleteSaved })).message);
    } catch {
      setMessage("Something went wrong on our side. Try again in a minute.");
    }
    setBusy(false);
  }

  return (
    <section aria-labelledby="uscis-reading-h" className="border-2 border-border bg-card p-5 sm:p-6">
      <BoldPicture name="card" framed eager className="float-right mb-2 ml-3 w-20 sm:w-28" />
      <h2 id="uscis-reading-h" className={`flex items-center gap-2 ${CARD_TITLE}`}>
        <IdentificationCardIcon aria-hidden="true" weight="bold" className="size-6 text-primary-text" /> Your USCIS account updates
      </h2>{" "}
      <p className="mt-2 text-base text-muted-foreground">
        {mine.on && mine.consentedAt
          ? `On since ${checkedLabel(mine.consentedAt)}. The extension reads what your account shows when you open the USCIS site in that browser.`
          : mine.consentedAt
            ? "Reading is off. What was saved stays until you delete each update."
            : "What you saved from the reader, kept until you delete each update."}
      </p>{" "}
      {mine.on && mine.background ? (
        <p
          className={
            mine.signedIn === false
              ? "mt-2 border-2 border-data-warn-ink bg-data-warn/15 px-3 py-2 text-base font-semibold text-data-warn-ink"
              : "mt-2 border-2 border-data-good-ink bg-data-good/10 px-3 py-2 text-base font-semibold text-data-good-ink"
          }
        >
          {mine.signedIn === false
            ? `USCIS signed you out${mine.sessionCheckedAt ? ` (checked ${checkedLabel(mine.sessionCheckedAt)})` : ""}. Open your USCIS account in that browser and reading starts again.`
            : `Reading while the tab is closed${mine.signedIn && mine.sessionCheckedAt ? `: signed in to USCIS at the last check, ${checkedLabel(mine.sessionCheckedAt)}` : ""}.`}
        </p>
      ) : null}{" "}
      {mine.reads.length > 0 ? (
        <ul className="clear-both mt-3 divide-y divide-border border-y-2 border-border">
          {mine.reads.map((r) => (
            <li key={r.receipt} className="flex items-start gap-3 py-3 text-base">
              <Badge className="mt-0.5 shrink-0 bg-foreground text-background">{r.form ?? "Receipt"}</Badge>{" "}
              <div className="min-w-0 flex-1">
                <span data-private className="block font-mono font-bold [overflow-wrap:anywhere]">{r.receipt}</span>{" "}
                {r.status ? <span className="block">{r.status}</span> : null}{" "}
                {r.lastUpdate ? (
                  <span className="block font-semibold">
                    {`Newest update ${r.lastUpdate.code ? `${codeWithMeaning(r.lastUpdate.code, ", ")},` : "without a code,"} on ${shortDate(r.lastUpdate.on) ?? r.lastUpdate.on}`}
                  </span>
                ) : null}{" "}
                <span className="block text-sm text-muted-foreground">Saved {checkedLabel(r.readAt)}</span>{" "}
                {r.caseId ? (
                  <Link href={`/cases/${r.caseId}`} className="link inline-flex min-h-11 items-center">
                    See the update on the case
                  </Link>
                ) : (
                  <span className="block text-sm text-muted-foreground">Not on a case.</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : null}{" "}
      <div className="mt-4 flex flex-wrap gap-3">
        {mine.on ? (
          <Button type="button" variant="outline" onClick={() => void off(false)} disabled={busy} className="min-h-11">
            Turn off
          </Button>
        ) : null}{" "}
        <Button type="button" variant="outline" onClick={() => void off(true)} disabled={busy} className="min-h-11">
          {mine.on ? "Turn off and delete what was saved" : "Delete everything saved"}
        </Button>{" "}
        <AccountPasteButton from="settings" className="text-base">
          Add newer updates
        </AccountPasteButton>
      </div>{" "}
      {message ? (
        <p role="status" className="mt-3 text-base">
          {message}
        </p>
      ) : null}
    </section>
  );
}
