/**
 * What the owner's own readers call each private source of the estimate comparison.
 *
 * The repository is public, so it writes every source as a letter ("Rival C"). The names sit in one Convex server
 * value, SCORECARD_SOURCE_NAMES, a JSON object by letter ({"C": "..."}), and are put in place of the letters only on
 * their way to the admin panel and the owner's morning report. Unset, unreadable or without a letter, the letter
 * stays. Nothing public reads this.
 */
export type SourceNames = Readonly<Record<string, string>>;

export function sourceNames(raw: string | undefined = process.env.SCORECARD_SOURCE_NAMES): SourceNames {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter((e): e is [string, string] => /^[A-Z]$/.test(e[0]) && typeof e[1] === "string" && e[1].trim() !== ""),
    );
  } catch {
    return {};
  }
}

/** A sentence with each named source's letter swapped for its name. */
export function nameSources(text: string, names: SourceNames): string {
  return text.replace(/\bRival ([A-Z])\b/g, (whole, letter: string) => names[letter] ?? whole);
}

/** The same through every string of a value, so a whole report reads one way. */
export function nameSourcesIn<T>(value: T, names: SourceNames): T {
  if (Object.keys(names).length === 0) return value;
  if (typeof value === "string") return nameSources(value, names) as T;
  if (Array.isArray(value)) return value.map((v: unknown) => nameSourcesIn(v, names)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, nameSourcesIn(v as unknown, names)])) as T;
  }
  return value;
}
