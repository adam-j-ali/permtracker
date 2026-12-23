import Link from "next/link";

/**
 * How often a receipt's status is checked, wherever one is shown: the sample's pace, the public page's lag behind the
 * notice, and the way to have it checked every hour. One line, so every surface says the same thing.
 */
export function ReceiptCadenceLine({
  followHref = "/uscis-case-status",
  followWords = "Follow a receipt",
  className,
}: {
  followHref?: string;
  followWords?: string;
  className?: string;
}) {
  return (
    <p className={className}>
      We check each receipt about every 3 days. The public Case Status page can lag your notice.{" "}
      <Link href={followHref} className="link inline-flex min-h-11 items-center font-bold">
        {followWords}
      </Link>{" "}
      and we check it every hour and email you when it changes.
    </p>
  );
}
