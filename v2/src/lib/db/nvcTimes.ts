/** State's weekly NVC Timeframes readings, newest first (scripts/ingest_nvc_timeframes.py): none stored reads as none. */
import { cache } from "react";

import { doc } from "@/lib/db/publicData";
import type { NvcReading } from "@/lib/db/planFigures";

export const getNvcReadings = cache(async (): Promise<NvcReading[]> => (await doc<{ readings?: NvcReading[] }>("nvc_timeframes"))?.readings ?? []);
