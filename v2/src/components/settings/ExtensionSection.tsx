"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { PuzzlePieceIcon } from "@phosphor-icons/react";

import { SavedFactAsk } from "@/components/cases/detail/SavedFactAsk";
import { api } from "@convex/_generated/api";

/**
 * Under API keys: the browsers signed in to the Chrome extension, and the page that signs them out
 * (/settings/extension). Shown only once one has signed in, so nobody meets an extension they never installed.
 */
export default function ExtensionSection() {
  const mine = useQuery(api.extensionLink.mine, {});
  if (!mine || mine.browsers === 0) return null;
  return (
    <section aria-labelledby="extension-settings-h" className="border-2 border-border bg-card p-5 sm:p-6">
      <h2 id="extension-settings-h" className="flex items-center gap-2 font-heading text-xl font-bold">
        <PuzzlePieceIcon aria-hidden="true" weight="bold" className="size-6 text-primary-text" /> Chrome extension
      </h2>{" "}
      <p className="mt-2 text-base text-muted-foreground">
        {mine.browsers === 1 ? "Signed in on 1 browser." : `Signed in on ${mine.browsers} browsers.`}
      </p>{" "}
      <Link href="/settings/extension" className="mt-3 inline-flex min-h-11 items-center font-bold underline underline-offset-4">
        See or sign out the browsers
      </Link>{" "}
      <SavedFactAsk uses={["priorityOutside"]} className="mt-3" />
    </section>
  );
}
