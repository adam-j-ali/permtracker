import { readStepTimes } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** How long each USCIS step takes, from the receipts the sample watched move: every form unless ?form=, every office unless ?office=. */
export const GET = apiGet(async ({ url }) => readStepTimes({ form: url.searchParams.get("form"), office: url.searchParams.get("office") }));
