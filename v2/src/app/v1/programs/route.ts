import { readImmigrationPrograms } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** Where the diversity visa, refugee and parole programs stand (?program=). */
export const GET = apiGet(async ({ url }) => readImmigrationPrograms(url.searchParams.get("program")));
