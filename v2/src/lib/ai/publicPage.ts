/**
 * The public page the assistant was asked to open, found by the name the site itself gives it. The names and the
 * addresses are the search palette's own index (lib/search/siteIndex.ts), so a new page is reachable the day it has a
 * name, and nothing outside that index can be opened.
 */

import { staticIndex, type SiteIndexEntry } from '@/lib/search/siteIndex';

/** How many near names a miss offers back. */
const NEAR_PAGES = 6;

const plain = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export type FoundPage = { href: string; name: string } | { near: string[] };

/**
 * The page with that address, name or visitor's question; else the one page whose name holds every word asked. Two or
 * more, or none, come back as names to choose from, never a guess.
 */
export function findPublicPage(asked: string, index: readonly SiteIndexEntry[] = staticIndex()): FoundPage {
  const want = plain(asked);
  const hit =
    index.find((e) => e.href === asked.trim()) ??
    index.find((e) => plain(e.label) === want) ??
    index.find((e) => e.aliases?.some((a) => plain(a) === want));
  if (hit) return { href: hit.href, name: hit.label };
  const words = want.split(' ').filter(Boolean);
  if (words.length === 0) return { near: [] };
  const holding = index.filter((e) => {
    const name = ` ${plain(e.label)} `;
    return words.every((w) => name.includes(` ${w} `));
  });
  if (holding.length === 1) return { href: holding[0]!.href, name: holding[0]!.label };
  const near = holding.length > 0 ? holding : index.filter((e) => words.some((w) => ` ${plain(`${e.label} ${e.keywords}`)} `.includes(` ${w} `)));
  return { near: near.slice(0, NEAR_PAGES).map((e) => e.label) };
}
