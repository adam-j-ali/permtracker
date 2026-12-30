import "server-only";

import { cache } from "react";

import type { UscisH1bRecord } from "../uscisH1b";
import { readHubRecord } from "./uscisHubRecord";

/** One employer's H-2A workers as USCIS decided them (scripts/ingest_uscis_h2a_hub.py), shaped as the H-1B record is. */
export const getUscisH2aRecord = cache(async (slug: string): Promise<UscisH1bRecord | null> =>
  readHubRecord("uscis_h2a_employers", slug),
);
