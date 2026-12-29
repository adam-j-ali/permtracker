import { readN400Offices } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** The N-400 at each field office, or at ?office=; with ?filed= (a month), when everyone who filed then is likely decided. */
export const GET = apiGet(async ({ url }) => readN400Offices({ office: url.searchParams.get("office"), filed: url.searchParams.get("filed") }));
