import { EnvelopeOpenIcon } from "@phosphor-icons/react/ssr";

import { buttonVariants } from "@/components/ui/button";
import { mailboxOf } from "@/lib/mailbox";
import { cn } from "@/lib/utils";

/**
 * After an email that has to be opened (an alert's confirmation, a sign-up or reset code): the button to the mailbox it
 * went to, and what to do when it isn't there. An address whose mailbox can't be told gets the words alone.
 */
export function OpenMailbox({ address, variant = "default", className }: { address: string; variant?: "default" | "outline"; className?: string }) {
  const box = mailboxOf(address);
  if (!box) return <p className={cn("text-base leading-relaxed text-soft", className)}>Not in your inbox? Look in Spam.</p>;
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2", className)}>
      <a
        href={box.href}
        target="_blank"
        rel="noopener noreferrer"
        data-ph-capture-attribute-cta="open-mailbox"
        className={cn(buttonVariants({ variant }), "min-h-11 max-sm:w-full")}
      >
        <EnvelopeOpenIcon weight="bold" aria-hidden="true" /> {`Open ${box.name}`}
      </a>{" "}
      <span className="text-sm text-soft">{box.findsSpam ? "It finds the email in any folder, Spam too." : "Not in your inbox? Look in Spam."}</span>
    </div>
  );
}
