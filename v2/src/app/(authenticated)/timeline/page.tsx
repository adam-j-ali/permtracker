/**
 * Timeline Page
 * Multi-case Gantt chart visualization for case progress.
 *
 * Features:
 * - Time range control (3/6/12/24 months)
 * - Case selector for filtering visible cases
 * - Interactive timeline grid with stages
 * - Stage-based color coding with legend
 * - Click-to-filter single case preview mode
 * - Zoom control (50-200%)
 * - Auto-resize row heights based on case count
 *
 * Layout:
 * 1. Header with controls (time range, case selector, zoom)
 * 2. Main timeline grid (scrollable)
 * 3. Legend footer
 */

import type { Metadata } from "next";
import { CaseCorpus } from "@/components/app/CaseCorpus";
import { getUsualFigures } from "@/lib/db/planFigures";
import { TimelinePageClient } from "./TimelinePageClient";

export const metadata: Metadata = {
  title: "Timeline",
  robots: { index: false, follow: false },
};

/** `?view=summary` opens the waiting side on its own road at a glance, `?view=steps` step by step. */
export default async function TimelinePage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  const [usual, { view }] = await Promise.all([getUsualFigures(), searchParams]);
  return (
    <CaseCorpus page="timeline">
      <TimelinePageClient usual={usual} view={view === "steps" || view === "summary" ? view : "chart"} />
    </CaseCorpus>
  );
}
