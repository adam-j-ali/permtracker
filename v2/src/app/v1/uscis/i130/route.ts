import { readUscisI130 } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** Where USCIS holds the waiting I-130s, by quarter end, and each office's newest quarter. */
export const GET = apiGet(async () => readUscisI130());
