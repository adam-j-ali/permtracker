import { keylessGet, keylessOptions } from "@/lib/api/keyless";
import { readCase } from "@/lib/api/reads";
import { normaliseRecordCaseNumber } from "@/lib/flagCaseNumber";

export const dynamic = "force-dynamic";

/**
 * GET /api/extension/case?number=G-100-26045-123456: the Chrome extension's case lookup. The same record as the API's
 * /v1/cases/{caseNumber} (PERM, wage request, LCA, H-2A, H-2B or CW-1), from what our records hold; it never asks DOL
 * (the case page does that). No key, under the extension's shared limits (src/lib/api/keyless.ts).
 */
export const GET = keylessGet(
  "extension",
  (url) => {
    const raw = (url.searchParams.get("number") ?? "").slice(0, 40);
    const ref = normaliseRecordCaseNumber(raw);
    return ref
      ? { ok: true, value: ref.caseNumber }
      : { ok: false, message: "Send a DOL case number as ?number=, like G-100-26045-123456, P-100-..., or I-200-...." };
  },
  (number) => readCase(number),
);

export const OPTIONS = keylessOptions;
