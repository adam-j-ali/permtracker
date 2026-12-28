import { readDateCalculation } from "@/lib/api/dateReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** A filing date or deadline worked out from the caller's own dates, by the rule its calculator page uses. */
export const GET = apiGet<{ calculation: string }>(async ({ url }, { calculation }) => readDateCalculation(calculation, (name) => url.searchParams.get(name) ?? ""));
