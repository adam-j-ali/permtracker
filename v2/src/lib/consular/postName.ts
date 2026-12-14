/** "new-delhi" as "New Delhi": a stored post's name where the list of names isn't at hand. */
export function postNameFromSlug(slug: string): string {
  return slug
    .split("-")
    .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(" ");
}
