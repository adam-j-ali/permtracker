import { readRecordLists } from "@/lib/api/recordReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** GET /v1/records: every list of records the search holds, with each field's key, kind and choices. */
export const GET = apiGet(async () => readRecordLists());
