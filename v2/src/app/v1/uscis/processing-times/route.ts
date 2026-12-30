import { readUscisProcessingTimes } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** USCIS's posted processing times: every form unless ?form=, every office unless ?office= (with an office, each time's history). */
export const GET = apiGet(async ({ url }) =>
  readUscisProcessingTimes({ form: url.searchParams.get("form"), office: url.searchParams.get("office"), visa: url.searchParams.get("visa"), zip: url.searchParams.get("zip"), state: url.searchParams.get("state") }),
);
