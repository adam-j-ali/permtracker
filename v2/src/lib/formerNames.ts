/**
 * An employer that changed its name has two pages: DOL's rows keep the name they were filed under, so the pages are
 * never merged, and each says where the other is. The pairs come from DOL's own files, where a filing often prints the
 * old name beside the new one, and from a short list typed from the SEC's record (scripts/data/former_names.json,
 * written by scripts/former_names.py). A name withheld at its owner's request is left out on both sides.
 */
import table from "../../scripts/data/former_names.json";
import { neutralPageEntry } from "./privacy/withheld";

export interface NameChange {
  slug: string;
  name: string;
  /** Whether the other page holds the newer name or the older one. */
  is: "now" | "was";
  /** The name as a DOL filing prints both, or null for one read from the SEC. */
  printed: string | null;
  /** The last day of the former name, where the record gives one. */
  until: string | null;
}

interface Pair {
  now: string;
  nowName: string;
  was: string;
  wasName: string;
  printed?: string;
  until?: string;
}

const PAIRS: readonly Pair[] = [...table.hand, ...table.printed];

export function nameChangesOf(slug: string): NameChange[] {
  if (neutralPageEntry("employer", slug)) return [];
  return PAIRS.flatMap((p): NameChange[] => {
    const rest = { printed: p.printed ?? null, until: p.until ?? null };
    if (p.now === slug) return [{ slug: p.was, name: p.wasName, is: "was", ...rest }];
    if (p.was === slug) return [{ slug: p.now, name: p.nowName, is: "now", ...rest }];
    return [];
  }).filter((c) => !neutralPageEntry("employer", c.slug));
}
