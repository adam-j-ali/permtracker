import { readUscisAsylum } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** The I-589s at each asylum office, up to the last day USCIS published, and what people's shared timelines add up to. */
export const GET = apiGet(async () => readUscisAsylum());
