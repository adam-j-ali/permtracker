import { keylessGet, keylessOptions } from "@/lib/api/keyless";
import { readCourt } from "@/lib/extension/server";

export const dynamic = "force-dynamic";

/**
 * GET /api/extension/court?name=Miami: one immigration court's figures, as its page prints them, and the page. No key,
 * under the extension's shared limits.
 */
export const GET = keylessGet(
  "extension",
  (url) => {
    const name = (url.searchParams.get("name") ?? "").replace(/\s+/g, " ").trim();
    return name && name.length <= 80
      ? { ok: true, value: name }
      : { ok: false, message: "Send ?name= and an immigration court's city, such as Miami." };
  },
  (name) => readCourt(name),
);

export const OPTIONS = keylessOptions;
