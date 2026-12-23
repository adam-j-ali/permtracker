import Link from "next/link";
import type { ReactNode } from "react";

/**
 * A card that opens its section of the case form. The link is laid over the card, never wrapped round it: a card holds
 * links of its own (a case or receipt number, PublicNumber), which sit above it.
 */
export function CardEditLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <div className="detail-card-link relative">
      <Link href={href} className="absolute inset-0 z-10 focus-visible:outline-none" title="Edit in case form" aria-label="Edit in case form" />{" "}
      {children}
    </div>
  );
}
