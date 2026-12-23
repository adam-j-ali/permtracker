import { searchRecordList } from "@/lib/api/recordReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/**
 * GET /v1/records/{list}?state=CA&by=step&sort=n-desc&q=words&page=2: one list's rows, or its counts grouped by up
 * to four fields, by the same arguments as the site's search address for that list.
 */
export const GET = apiGet<{ list: string }>(async ({ url, caller }, { list }) => searchRecordList(list, url.searchParams, caller.account));
