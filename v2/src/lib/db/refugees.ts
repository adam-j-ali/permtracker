import "server-only";

import { doc } from "@/lib/db/publicData";
import type { RefugeeDoc } from "@/lib/refugees";

/** The refugee admissions report, written by scripts/ingest_refugee_admissions.py. Null until it's loaded. */
export async function getRefugeeAdmissions(): Promise<RefugeeDoc | null> {
  return doc<RefugeeDoc>("refugee_admissions");
}
