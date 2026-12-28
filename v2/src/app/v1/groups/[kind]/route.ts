import { findGroups } from "@/lib/api/reads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** PERM decisions by city, industry, country of citizenship or state, the busiest first. */
export const GET = apiGet<{ kind: string }>(async ({ url }, { kind }) =>
  findGroups(kind, url.searchParams.get("q") ?? "", Number(url.searchParams.get("limit") ?? 25) || 25),
);
