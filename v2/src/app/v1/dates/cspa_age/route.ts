import { personalDateRoute } from "@/lib/api/personalDates";

export const dynamic = "force-dynamic";

/** cspa_age is sent in a POST's body (src/lib/api/personalDates.ts). A GET only says so. */
const route = personalDateRoute("cspa_age");
export const GET = route.GET;
export const POST = route.POST;
