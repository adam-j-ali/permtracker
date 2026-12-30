import { readDateCalculation } from "@/lib/api/dateReads";
import { byAddressRefusal, isByPost } from "@/lib/api/personalDates";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** A filing date or deadline worked out from the caller's own dates, by the rule its calculator page uses. */
export const GET = apiGet<{ calculation: string }>(async ({ url }, { calculation }) =>
  // Each personal calculation has its own static route; this refuses a spelling of one that reaches here.
  isByPost(calculation) ? byAddressRefusal(calculation) : readDateCalculation(calculation, (name) => url.searchParams.get(name) ?? ""),
);
