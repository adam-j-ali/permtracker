import { personalDateRoute } from "@/lib/api/personalDates";

export const dynamic = "force-dynamic";

/** asylum_clock is sent in a POST's body (src/lib/api/personalDates.ts). A GET only says so. */
const route = personalDateRoute("asylum_clock");
export const GET = route.GET;
export const POST = route.POST;
