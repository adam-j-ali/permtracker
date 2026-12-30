import "server-only";

import { cache } from "react";

import { EMPLOYER_STAGES_MAX_AGE_MS, parseEmployerStagesDoc, type EmployerStagesDoc } from "../employerStages";
import { one } from "./client";
import { parsedOnce } from "./parsedOnce";

/**
 * The per-employer stage census the sweep writes into
 * `perm_docs['employer_stages']`. One point read; no fallback query on
 * purpose, because the fallback IS the 97,000-row group-by the doc exists to
 * avoid. A missing or stale doc renders as the page's empty state, which
 * names the sweep rather than pretending the record is empty. A failed read
 * throws: the under-review page and the numbers page keep their last good
 * render, and the pages that only borrow a figure name a recorded fallback.
 */
export const getEmployerStages = cache(async (): Promise<EmployerStagesDoc | null> => {
  const r = await one<{ json: string; computed_at: number | string }>(
    "SELECT json, computed_at FROM perm_docs WHERE key = ?",
    ["employer_stages"],
  );
  if (!r) return null;
  const computedAt = Number(r.computed_at) || 0;
  const now = Date.now();
  // Checking 190 KB of rows cost 1 to 2 ms a build. The kept answer still has its age asked each time.
  const read = parsedOnce("employer_stages", String(r.json), (json) => parseEmployerStagesDoc(json, computedAt, now));
  return now - computedAt > EMPLOYER_STAGES_MAX_AGE_MS ? null : read;
});
