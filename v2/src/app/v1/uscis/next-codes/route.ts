import { readNextCodes } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** What usually came next after a USCIS account code (?form=&code=). */
export const GET = apiGet(async ({ url }) => readNextCodes(url.searchParams.get("form"), url.searchParams.get("code")));
