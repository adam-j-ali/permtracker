import { IntentLink } from "@/components/ui/intent-link";

/**
 * How often a receipt's status is checked, wherever one is shown: the sample's pace, the public page's lag behind the
 * notice, and the way to have it checked every hour. The link has its own line: a 44px target inside a sentence opens uneven gaps. One part, so every surface says the same thing.
 */
export function ReceiptCadenceLine({
  followHref = "/uscis-case-status",
  followWords = "Follow a receipt",
  offer = true,
  className,
}: {
  followHref?: string;
  followWords?: string;
  /** False where every receipt shown is already followed: the way to follow one is left out. */
  offer?: boolean;
  className?: string;
}) {
  return (
    <div className={className}>
      <p>The public Case Status page can lag your notice. A followed receipt&apos;s change is emailed, usually within the hour.</p>{" "}
      {offer ? (
        <IntentLink href={followHref} className="link inline-flex min-h-11 items-center font-bold">
          {followWords}
        </IntentLink>
      ) : null}
    </div>
  );
}
