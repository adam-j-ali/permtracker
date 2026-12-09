"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { IdentificationCardIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import ExtensionSection from "@/components/settings/ExtensionSection";
import UscisReadingSection from "@/components/settings/UscisReadingSection";

/**
 * Settings' "USCIS account" tab: the browser extension's sign-ins and the reading of the person's own USCIS account,
 * each shown once it's connected. With neither, the tab says what it's for and opens the reader, where pasting what the
 * account shows lists each update by date with what its code means.
 */
export default function UscisAccountTab() {
  const extension = useQuery(api.extensionLink.mine, {});
  const reading = useQuery(api.uscisAccountReads.mine, {});
  const connected =
    (!!extension && extension.browsers > 0) || (!!reading && reading.open && (reading.on || reading.reads.length > 0));
  return (
    <div className="space-y-6">
      <ExtensionSection />
      <UscisReadingSection />
      {extension !== undefined && reading !== undefined && !connected ? (
        <section aria-labelledby="uscis-account-h" className="border-2 border-border bg-card p-5 sm:p-6">
          <h2 id="uscis-account-h" className="flex items-center gap-2 font-heading text-xl font-bold">
            <IdentificationCardIcon aria-hidden="true" weight="bold" className="size-6 text-primary-text" /> Your USCIS
            account
          </h2>{" "}
          <p className="mt-2 max-w-prose text-base text-muted-foreground">
            Paste what your USCIS online account shows, and each update is listed by date with what its code is known to
            mean. If you use the PERM Tracker browser extension, its settings show here once it&apos;s connected.
          </p>{" "}
          <Link href="/uscis-account-reader" className="mt-3 inline-flex min-h-11 items-center font-bold underline underline-offset-4">
            Read your USCIS account updates
          </Link>
        </section>
      ) : null}
    </div>
  );
}
