import { postCaseBatch } from "@/lib/api/caseBatch";

export const dynamic = "force-dynamic";

/** Up to 25 DOL case numbers in one request, each answered as GET /v1/cases/{caseNumber} answers it (src/lib/api/caseBatch.ts). */
export const POST = postCaseBatch;
