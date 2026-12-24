/** The page before and the page after this one in its own list, in name order; the list comes round at both ends. */

import Link from "next/link";
import { ArrowLeftIcon, ArrowRightIcon } from "@phosphor-icons/react/ssr";

export interface Neighbour {
  href: string;
  name: string;
}

/** The entries either side of `href` once the list is in name order; none for a list too short to have two. */
export function neighboursOf(list: readonly Neighbour[], href: string): Neighbour[] {
  const sorted = [...list].sort((a, b) => a.name.localeCompare(b.name));
  const at = sorted.findIndex((x) => x.href === href);
  if (at < 0 || sorted.length < 3) return [];
  return [sorted.at(at - 1)!, sorted[(at + 1) % sorted.length]!];
}

export function Neighbours({ label, list, href, className }: { label: string; list: readonly Neighbour[]; href: string; className?: string }) {
  const [before, after] = neighboursOf(list, href);
  if (!before || !after) return null;
  return (
    <nav aria-label={label} className={`flex flex-wrap justify-between gap-x-6 gap-y-2 ${className ?? ""}`}>
      <Link href={before.href} className="link inline-flex min-h-11 items-center gap-2">
        <ArrowLeftIcon aria-hidden="true" className="h-4 w-4 shrink-0" />{" "}
        <span>{before.name}</span>
      </Link>{" "}
      <Link href={after.href} className="link inline-flex min-h-11 items-center gap-2">
        <span>{after.name}</span>{" "}
        <ArrowRightIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
      </Link>
    </nav>
  );
}
