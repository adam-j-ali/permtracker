import { CSPA_BY_ADDRESS, postCspaAge } from "@/lib/api/cspaByPost";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** A child's CSPA age, from dates sent in the body (src/lib/api/cspaByPost.ts). A GET only says so. */
export const GET = apiGet(async () => CSPA_BY_ADDRESS, { sandbox: async () => CSPA_BY_ADDRESS });
export const POST = postCspaAge;
