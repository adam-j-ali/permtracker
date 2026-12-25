import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { readSandboxCalls } from "@/lib/uscis/callLog";
import { sandboxDemoOpen } from "@/lib/uscis/demoOpen";
import { browserAskedForSandbox, isAdminSession } from "@/lib/uscis/sandboxSession";
import { softFail } from "@/lib/softRead";

import { UscisCallsView } from "./UscisCallsView";

export const metadata: Metadata = {
  title: "Admin: USCIS calls",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** The last calls to USCIS's test system, for the admin alone: checked here on the server before anything is read. */
export default async function UscisCallsPage() {
  if (!sandboxDemoOpen() || !(await isAdminSession())) notFound();
  const calls = await readSandboxCalls().catch(softFail("uscis.readSandboxCalls", null));
  return <UscisCallsView calls={calls} on={await browserAskedForSandbox()} />;
}
