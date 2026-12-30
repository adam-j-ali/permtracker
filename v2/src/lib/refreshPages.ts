import { revalidateTag } from "next/cache";
import { NEXT_CACHE_IMPLICIT_TAG_ID } from "next/dist/lib/constants";

/**
 * Refresh a page whose figures move a little many times a day (our DOL sweep's, the receipt sample's): the first visit is
 * shown the kept copy and has the new one drawn behind it, so nobody waits for the drawing (a popular page takes 2 to
 * 11 s). An hour after the refresh the kept copy isn't shown any more (`SHOWN_AFTER_REFRESH_MS` in page-cache.cjs). `file`
 * names every page of a route file, by its path with the route groups.
 *
 * `revalidatePath` throws the kept copy away at once, and stays the way for everything else: what must be gone (a
 * person's timeline, a review, a firm's own words), and news people are told of and come to read (a case that moved, a
 * new bulletin). The tags are the ones it uses (`refreshPages.test.ts`).
 */
export function refreshPage(path: string, { file = false } = {}): void {
  const tag = `${NEXT_CACHE_IMPLICIT_TAG_ID}${path}${file ? "/page" : ""}`;
  for (const name of path === "/" ? [tag, `${tag}index`] : [tag]) revalidateTag(name, "max");
}
