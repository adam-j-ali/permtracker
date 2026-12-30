import "server-only";

import { cache } from "react";

import type { UscisH1bRecord } from "../uscisH1b";
import { readHubRecord } from "./uscisHubRecord";

/** One employer's USCIS H-1B decisions (scripts/ingest_uscis_h1b_hub.py). */
export const getUscisH1bRecord = cache(async (slug: string): Promise<UscisH1bRecord | null> =>
  readHubRecord("uscis_h1b_employers", slug),
);
