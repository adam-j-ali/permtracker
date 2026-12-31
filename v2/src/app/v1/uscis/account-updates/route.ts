import { readAccountUpdates } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** How often USCIS account updates come and what came next, for one group (?form=&office=&center=&category=&country=&code=). */
export const GET = apiGet(async ({ url }) =>
  readAccountUpdates(Object.fromEntries(["form", "office", "center", "category", "country", "code"].map((name) => [name, url.searchParams.get(name)]))),
);
