import { personalDateRoute } from "@/lib/api/personalDates";

export const dynamic = "force-dynamic";

/** job_change is sent in a POST's body (src/lib/api/personalDates.ts). A GET only says so. */
const route = personalDateRoute("job_change");
export const GET = route.GET;
export const POST = route.POST;
