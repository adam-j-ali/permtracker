"use client";

import { useQuery } from "convex/react";
import { IdentificationCardIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { AccountPasteButton } from "@/components/cases/AccountPasteButton";
import { BoldPicture } from "@/components/ui/bold-picture";
import ExtensionSection from "@/components/settings/ExtensionSection";
import ExtensionSteps from "@/components/settings/ExtensionSteps";
import UscisReadingSection from "@/components/settings/UscisReadingSection";
import VisaReadingSection from "@/components/settings/VisaReadingSection";
import { CARD_TITLE } from "@/lib/pageTitle";

/**
 * Settings' "USCIS account" tab: the browser extension's sign-ins and the reading of the person's own USCIS account,
 * each shown once it's connected (with the extension's two steps once the store lists it). With neither, the tab says what it's for and opens the reader, where pasting what the
 * account shows lists each update by date with what its code means.
 */
export default function UscisAccountTab() {
  const extension = useQuery(api.extensionLink.mine, {});
  const reading = useQuery(api.uscisAccountReads.mine, {});
  const connected =
    (!!extension && extension.browsers > 0) || (!!reading && (reading.on || reading.reads.length > 0));
  return (
    <div className="space-y-6">
      <ExtensionSection />
      <UscisReadingSection />
      <VisaReadingSection />
      {extension !== undefined && reading !== undefined && !connected ? (
        <section aria-labelledby="uscis-account-h" className="border-2 border-border bg-card p-5 sm:p-6">
          <BoldPicture name="card" framed eager className="float-right mb-2 ml-3 w-20 sm:w-28" />
          <h2 id="uscis-account-h" className={`flex items-center gap-2 ${CARD_TITLE}`}>
            <IdentificationCardIcon aria-hidden="true" weight="bold" className="size-6 text-primary-text" /> Your USCIS
            account
          </h2>{" "}
          <p className="mt-2 max-w-prose text-base text-muted-foreground">
            Paste what your USCIS online account shows, and each update is listed by date with what its code is known to
            mean. Save them to your case and they&apos;re listed here, to add to or delete.
          </p>{" "}
<div className="mt-3">
            <AccountPasteButton from="settings" className="text-base font-bold">
              Add from your USCIS account
            </AccountPasteButton>
          </div>
        </section>
      ) : null}{" "}
      {extension && extension.browsers === 0 ? <ExtensionSteps /> : null}
    </div>
  );
}
