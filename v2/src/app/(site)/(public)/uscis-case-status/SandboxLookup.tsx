import { FlaskIcon } from "@phosphor-icons/react/ssr";
import { IntentLink } from "@/components/ui/intent-link";

import { UscisReceiptForm } from "@/components/tools/UscisReceiptForm";
import { UscisStatusResult } from "@/components/tools/UscisStatusResult";
import { RECEIPT_SHAPE_MESSAGE, normaliseReceipt } from "@/lib/uscis/receipt";

import { USCIS_STATUS_FRAME } from "./frame";
import { UscisStatusHeading, UscisStatusIntro } from "./UscisStatusShell";

/**
 * The lookup while the admin's browser is on USCIS's test system (src/lib/uscis/sandboxSession.ts): the page's own
 * heading, form and answer. The rest of the page is left out on purpose. It remembers a typed number, sends it to the
 * sample's list, or offers to follow it, and a made-up case must reach none of those.
 */
export function SandboxLookup({ typed }: { typed: string }) {
  const receipt = typed ? normaliseReceipt(typed) : null;
  return (
    <div className={USCIS_STATUS_FRAME}>
      <div className="pt-10 sm:pt-12" />
      <header>
        <UscisStatusHeading /> {receipt ? null : <UscisStatusIntro live />}
      </header>{" "}
      <p className="mt-6 flex items-start gap-2 border-2 border-border bg-tint px-4 py-3 text-base leading-relaxed">
        <FlaskIcon className="mt-1 size-4 shrink-0" weight="fill" aria-hidden="true" />{" "}
        <span>
          <b className="font-bold">This browser is on USCIS&apos;s test system.</b> Only you see this, and its answers
          aren&apos;t stored.{" "}
          <IntentLink href="/admin/uscis-calls" className="link inline-flex min-h-11 items-center">
            See the calls, or switch back
          </IntentLink>
        </span>
      </p>{" "}
      <div className="mt-6 border-2 border-border bg-tint p-5 shadow-hard sm:p-6">
        <UscisReceiptForm defaultValue={typed} live />
      </div>{" "}
      {typed && !receipt ? <p className="mt-6 text-base leading-relaxed">{RECEIPT_SHAPE_MESSAGE}</p> : null}{" "}
      {receipt ? (
        <div className="mt-8">
          <UscisStatusResult receipt={receipt} />
        </div>
      ) : null}
    </div>
  );
}
