import { readCourt } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** One immigration court's figures. */
export const GET = apiGet<{ slug: string }>(async (_ctx, { slug }) => readCourt(slug));
