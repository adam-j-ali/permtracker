/**
 * An email address is never a firm's or an employer's name. DOL prints one where the name goes on a few forms; the
 * rule and the stored rows are `scripts/lib_address_names.py`'s, and `scripts/fixtures/address_names.json` holds the
 * two to one answer. Every read of the public data passes through it (`withoutAddresses` in ./withheldNames.ts), on
 * the site and on Convex, and so does DOL's live answer.
 */
const ADDRESS = /[^\s@<>()[\],;:/|]+@[a-z0-9.-]+\.[a-z]{2,24}\b/gi;

/** Words left beside an address that name nobody. */
const FILLER = new Set(
  ("email e mail mailto contact and or at of the co attn attorney attorneys law firm office offices esq na none " +
    "llc llp pc inc").split(" "),
);

export function holdsAddress(name: string | null | undefined): boolean {
  return !!name && name.includes("@") && name.search(ADDRESS) >= 0;
}

export function addressesIn(name: string): string[] {
  return name.match(ADDRESS) ?? [];
}

/** An employer's name as printed: without the address beside it, or null where the field held only an address. */
export function printedEmployer(name: string | null | undefined): string | null {
  if (!name) return null;
  if (!holdsAddress(name)) return name;
  const text = name.replace(ADDRESS, " ").replace(/\s+/g, " ").replace(/^[ ,;:\-/|<>()[\]]+|[ ,;:\-/|<>()[\]]+$/g, "");
  const words = text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !FILLER.has(w));
  return words.some((w) => w.length > 1) ? text : null;
}
