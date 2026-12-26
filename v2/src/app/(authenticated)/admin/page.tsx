import type { Metadata } from "next";
import { getGoogleDays } from "@/lib/db/googleDays";
import { getPermLine } from "@/lib/db/permLine";
import { softFail } from "@/lib/softRead";
import { sandboxDemoOpen } from "@/lib/uscis/demoOpen";
import AdminDashboardClient from "./AdminDashboardClient";

export const metadata: Metadata = {
  title: "Admin dashboard",
  description: "Admin dashboard for managing users and system data",
  robots: { index: false, follow: false },
};

// DOL's month moves with the daily check, so the page is never older than an hour.
export const revalidate = 3600;

export default async function AdminPage() {
  const line = await getPermLine().catch(softFail("admin.permLine", null));
  const google = await getGoogleDays().catch(softFail("admin.googleDays", []));
  return <AdminDashboardClient google={google} dolMonth={line?.month ?? null} uscisCalls={sandboxDemoOpen()} />;
}
