import { cleanFormStep, readUscisForm } from "@/lib/api/formReads";
import { keylessGet, keylessOptions } from "@/lib/api/keyless";

export const dynamic = "force-dynamic";

/** GET /v1/lookup/form?step=...: "which USCIS form do I need", one question at a time. No key, like the other lookups. */
export const GET = keylessGet("form", (url) => cleanFormStep(url.searchParams.get("step")), (step) => readUscisForm(step));

export const OPTIONS = keylessOptions;
