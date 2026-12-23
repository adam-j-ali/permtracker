const SITE = "permtracker.app";

/**
 * A line people paste ends with its page's address. An app's share link takes the two apart: the words, and the page they
 * go to ("/perm-updates/2026-12-22"). The words drop the label that only introduces the address ("Every case:"), since
 * an app puts the address where it likes. A line with no address of ours at its end is all words.
 */
export function splitShareLine(line: string): { words: string; path: string | null } {
  const cut = line.lastIndexOf(" ");
  const last = line.slice(cut + 1);
  if (cut < 0 || !last.startsWith(`${SITE}/`)) return { words: line, path: null };
  const words = line.slice(0, cut);
  const lead = words.endsWith(":") ? words.lastIndexOf(". ") : -1;
  return { words: lead > 0 ? words.slice(0, lead + 1) : words, path: last.slice(SITE.length) };
}
