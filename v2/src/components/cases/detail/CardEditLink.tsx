import Link from "next/link";
import type { ReactNode } from "react";

/**
 * A card that opens its section of the case form. The link is laid over the card, never wrapped round it: a card holds
 * links, hints and tooltips of its own, which globals.css
 * lifts above it (.detail-card-link).
 */
export function CardEditLink({ href, label, children }: { href: string; label: string; children: ReactNode }) {
  return (
    <div className="detail-card-link relative">
      <Link href={href} className="absolute inset-0 z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2" title={label} aria-label={label} />{" "}
      {children}
    </div>
  );
}
