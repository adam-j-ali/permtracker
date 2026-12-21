/**
 * Dashboard Page
 * Main dashboard view for authenticated users.
 *
 * Features:
 * - Welcome header with user name
 * - Auto-closure alert banner (when cases are auto-closed)
 * - Deadline enforcement check on login
 * - DeadlineHeroWidget (crown jewel, most prominent)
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
import { DashboardPageClient } from "./DashboardPageClient";
import { format, subDays } from "date-fns";
import { getEmployerStages } from "@/lib/db/employerStages";
import { employerMoves as employerMoves_ } from "@/lib/employerStages";
import { HomeFiguresProvider } from "@/components/greenCard/HomeFiguresProvider";
import { getAppCaseCorpus } from "@/lib/db/appCaseCorpus";
import { getFamilyLinePace } from "@/lib/db/bulletin";
import { getBulletinCheck } from "@/lib/db/bulletinCheck";
import { getPlanReading } from "@/lib/db/planFigures";
import { softFail } from "@/lib/softRead";

export const metadata: Metadata = {
  title: "Dashboard",
  robots: { index: false, follow: false },
};

export default async function DashboardPage() {
  // What "Your green card" dates a person's road with, none of it about the account: the case page's estimate corpus,
  // the planner's figures, the bulletin backtest and the family charts' pace. A read that fails is null, and the home
  // says that part couldn't be read; the rest of the dashboard is unaffected.
  const [corpus, reading, check, stages, family] = await Promise.all([
    getAppCaseCorpus().catch(softFail("dashboard/page.getAppCaseCorpus", null)),
    getPlanReading().catch(softFail("dashboard/page.getPlanReading", null)),
    getBulletinCheck().catch(softFail("dashboard/page.getBulletinCheck", null)),
    getEmployerStages().catch(softFail("dashboard/page.getEmployerStages", null)),
    getFamilyLinePace().catch(softFail("dashboard/page.getFamilyLinePace", null)),
  ]);
  const plan = reading ? { figures: reading.figures, asOf: reading.asOf ?? null, check, family } : null;
  // The last 8 days' employer moves only (the home shows this week's): page weight, every account the same.
  const since = format(subDays(new Date(), 8), "yyyy-MM-dd");
  const employerMoves = stages ? employerMoves_(stages).filter((m) => m.date >= since) : null;
  return (
    <HomeFiguresProvider figures={{ corpus, plan, employerMoves }}>
      <DashboardPageClient />
    </HomeFiguresProvider>
  );
}
