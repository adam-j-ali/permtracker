import { keylessGet, keylessOptions } from "@/lib/api/keyless";
import { readBulletinLine } from "@/lib/extension/server";

export const dynamic = "force-dynamic";

/**
 * GET /api/extension/bulletin?category=EB2&country=india: one employment or family line of the visa bulletin, this month's and
 * last month's cells as State printed them, and the line's page. No key, under the extension's shared limits.
 */
export const GET = keylessGet(
  "extension",
  (url) => {
    const category = (url.searchParams.get("category") ?? "").slice(0, 8);
    const country = (url.searchParams.get("country") ?? "").slice(0, 16);
    return category && country
      ? { ok: true, value: { category, country } }
      : { ok: false, message: "Send ?category= (such as EB2) and ?country= (worldwide, china, india, mexico or philippines)." };
  },
  ({ category, country }) => readBulletinLine(category, country),
);

export const OPTIONS = keylessOptions;
