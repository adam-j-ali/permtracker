import type { Metadata } from "next";
import { getGoogleDays, getGoogleSearch } from "@/lib/db/googleDays";
import { getPermLine } from "@/lib/db/permLine";
import { softFail } from "@/lib/softRead";
import { sandboxDemoOpen } from "@/lib/uscis/demoOpen";
import { isAdminSession } from "@/lib/uscis/sandboxSession";
import AdminDashboardClient from "./AdminDashboardClient";

export const metadata: Metadata = {
  title: "Admin dashboard",
  description: "Admin dashboard for managing users and system data",
  robots: { index: false, follow: false },
};

// Drawn for the one asking: a stored copy would hand the admin's figures to anyone signed in.
export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const line = await getPermLine().catch(softFail("admin.permLine", null));
  // Everything the page is given travels in its data, so what only the admin may see is read only for the admin.
  const [google, googleSearch] = (await isAdminSession())
    ? await Promise.all([getGoogleDays().catch(softFail("admin.googleDays", [])), getGoogleSearch().catch(softFail("admin.googleSearch", null))])
    : [[], null];
  return <AdminDashboardClient google={google} googleSearch={googleSearch} dolMonth={line?.month ?? null} uscisCalls={sandboxDemoOpen()} />;
}
