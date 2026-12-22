import { readJudge } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** One immigration judge's figures. */
export const GET = apiGet<{ slug: string }>(async (_ctx, { slug }) => readJudge(slug));
