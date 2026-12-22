import { FIND_READS } from "@/lib/db/findNames";
import { listPagingRefusal, takeListPage } from "@/lib/net/deepPaging";
import { findTarget } from "@/lib/search/find";
import { NAMES_MAX, namesIn } from "@/lib/search/nameList";
import { NUMBERS_TEXT_MAX } from "@/lib/search/numbers";
import { searchOn } from "@/lib/search/switch";

/**
 * GET /find?q=: the homepage's one box (U1, Dec 2026). The box is a plain GET form, so it works with JavaScript off,
 * and this answers it with a 307 to the page that answers the words: a pasted list of two or more case numbers as the
 * full search of exactly those cases (`?numbers=`), a case number's or a receipt's record, an employer's or a law
 * firm's page, or the full search with the words read as filters (src/lib/search/find.ts).
 *
 * GUARDED LIKE THE NAME SEARCH it reads: a list is read up to its own cap and the words to the search's, each cut
 * before anything walks it (src/lib/search/numbers.ts NUMBERS_TEXT_MAX, src/lib/search/limits.ts), nothing is
 * written (a GET acts on nothing), and each ask counts one name, or each name of a pasted list, against the name search's allowance for the address
 * (src/lib/net/deepPaging.ts), charged before the read, so a script walking names one ask at a time meets the same
 * limit the palette's lookup does. The answer goes to a path on this site, never another host, and isn't kept: the
 * names move nightly and the search switch can change.
 */
export async function GET(request: Request): Promise<Response> {
  const raw = new URL(request.url).searchParams.get("q") ?? "";
  const charge = takeListPage("entityNames", request, 0, Math.min(NAMES_MAX, namesIn(raw.slice(0, NUMBERS_TEXT_MAX))?.length ?? 1));
  if (!charge.ok) return listPagingRefusal(charge.retryAfter);
  const answer = await findTarget(raw, FIND_READS, { master: searchOn() });
  return new Response(null, { status: 307, headers: { Location: answer.href, "Cache-Control": "no-store" } });
}
