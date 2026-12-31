/** The page before and the page after this one in its own list; the list comes round at both ends. */

import { IntentLink } from "@/components/ui/intent-link";
import { ArrowLeftIcon, ArrowRightIcon } from "@phosphor-icons/react/ssr";

export interface Neighbour {
  href: string;
  name: string;
}

/**
 * The entries either side of `href`: in name order, or with `keepOrder` in the order the list arrives in. None for a list
 * too short to have two.
 */
export function neighboursOf(list: readonly Neighbour[], href: string, keepOrder = false): Neighbour[] {
  const sorted = keepOrder ? list : [...list].sort((a, b) => a.name.localeCompare(b.name));
  const at = sorted.findIndex((x) => x.href === href);
  if (at < 0 || sorted.length < 3) return [];
  return [sorted.at(at - 1)!, sorted[(at + 1) % sorted.length]!];
}

interface NeighboursProps {
  label: string;
  list: readonly Neighbour[];
  href: string;
  /** The list is already in the order its index page shows. */
  keepOrder?: boolean;
  className?: string;
}

export function Neighbours({ label, list, href, keepOrder, className }: NeighboursProps) {
  const [before, after] = neighboursOf(list, href, keepOrder);
  if (!before || !after) return null;
  return (
    <nav aria-label={label} className={`flex flex-wrap justify-between gap-x-6 gap-y-2 ${className ?? ""}`}>
      <IntentLink href={before.href} className="link inline-flex min-h-11 items-center gap-2">
        <ArrowLeftIcon aria-hidden="true" className="h-4 w-4 shrink-0" />{" "}
        <span>{before.name}</span>
      </IntentLink>{" "}
      <IntentLink href={after.href} className="link inline-flex min-h-11 items-center gap-2">
        <span>{after.name}</span>{" "}
        <ArrowRightIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
      </IntentLink>
    </nav>
  );
}
