import { readGroup } from "@/lib/api/reads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** One city's, industry's, country's or state's PERM record. */
export const GET = apiGet<{ kind: string; slug: string }>(async (_ctx, { kind, slug }) => readGroup(kind, slug));
