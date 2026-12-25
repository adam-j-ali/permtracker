import "server-only";

import type { EditionsDoc } from "@/lib/formEditions";
import { one } from "./client";

/** Each form's newest entry on USCIS's form updates page (scripts/ingest_uscis_news.py, once a day); null before the first read. */
export async function getFormEditions(): Promise<EditionsDoc | null> {
  const row = await one<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'uscis_form_editions'");
  return row ? (JSON.parse(String(row.json)) as EditionsDoc) : null;
}
