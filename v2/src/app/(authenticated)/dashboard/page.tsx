/**
 * Dashboard Page
 * Main dashboard view for authenticated users.
 *
 * Features:
 * - Welcome header with user name
 * - Auto-closure alert banner (when cases are auto-closed)
 * - Deadline enforcement check on login
 * - DeadlineHeroWidget (crown jewel, most prominent)
 * - DecisionsAhead: when DOL and USCIS are likely to decide the waiting cases
 * - Summary tiles grid showing case counts by stage
 * - Two-column layout: Upcoming Deadlines | Recent Activity
 * - Add Case button (call to action)
 *
 * Layout:
 * 1. Welcome header
 * 2. Auto-closure alert banner (if any)
 * 3. Deadline Hero Widget (full width)
 * 4. Summary Tiles Grid
 * 5. Two-column: UpcomingDeadlinesWidget | RecentActivityWidget
 * 6. AddCaseButton (full width)
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardPageClient } from "./DashboardPageClient";
import { DashboardSkeleton } from "@/components/dashboard/DashboardShell";
import { HomeFiguresProvider } from "@/components/greenCard/HomeFiguresProvider";
import { readHomeFigures } from "@/lib/db/homeFigures";
import { FirstReadsProvider } from "@/components/app/FirstReads";
import { readFirstScreen } from "@/lib/firstReads";
import { api } from "@convex/_generated/api";

export const metadata: Metadata = {
  title: "Dashboard",
  robots: { index: false, follow: false },
};

// Rendered for each request, never stored: it carries the person's own first reads (lib/firstReads.ts).
export const dynamic = "force-dynamic";

export default function DashboardPage() {
  // Neither is awaited: see HomeFiguresProvider. Neither rejects. The first reads are the person's own, and only what
  // their side's first screen draws (the person and their profile go with them).
  const first = readFirstScreen({
    managing: [api.dashboard.getSummary, api.dashboard.getDeadlines, api.cases.list],
    waiting: [api.dashboard.getSummary, api.cases.list, api.dashboard.getDeadlines, api.caseReceipts.mine, api.emailPrefs.mine, api.uscisAccountReads.noticesMine],
  });
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <HomeFiguresProvider figures={readHomeFigures()}>
        <FirstReadsProvider reads={first}>
          <DashboardPageClient />
        </FirstReadsProvider>
      </HomeFiguresProvider>
    </Suspense>
  );
}
