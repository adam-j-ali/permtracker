import { makeUscisCaseStatusHandler } from "@/lib/uscis/routeHandler";
import { uscisAnswers } from "@/lib/uscis/torchClient";
import { lookupSandboxCase, lookupUscisCase } from "@/lib/db/uscisCaseStatus";
import { inSandboxSession } from "@/lib/uscis/sandboxSession";

/**
 * `GET /api/uscis-case-status?receipt=EAC3512345678`
 *
 * Only handler names may be exported from a route file; everything else is
 * in `src/lib/uscis/routeHandler.ts`. Dynamic by construction: it reads the
 * query string and its answer is `no-store`.
 */
export const dynamic = "force-dynamic";

export const GET = makeUscisCaseStatusHandler({
  lookup: (receipt, now) => lookupUscisCase(receipt, now),
  enabled: uscisAnswers,
  sandbox: { asked: () => inSandboxSession(), lookup: (receipt, now) => lookupSandboxCase(receipt, now) },
});
