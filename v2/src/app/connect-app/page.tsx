/**
 * /connect-app: the authorization endpoint of the assistants' sign-in (convex/connectorApps.ts). An app sends the
 * person here; this reads its request on the server by the one rule (convex/lib/connectorRequest.ts), and the page
 * asks them. A request with no query is one that waited in the tab through sign-in.
 */
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { connectorOpen } from "@/lib/connector/open";
import { APP_PAGE_TITLE } from "@/lib/pageTitle";
import { readAuthorizationRequest } from "@convex/lib/connectorRequest";
import { Consent, Resume } from "./Consent";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Connect an app",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function ConnectAppPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const open = await connectorOpen();
  if (open === false) notFound();
  if (open === null) throw new Error("The connector switch couldn't be read.");

  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(await searchParams)) {
    for (const v of Array.isArray(value) ? value : [value]) if (v !== undefined) params.append(name, v);
  }
  if (params.size === 0) return <Resume />;

  const read = readAuthorizationRequest(params);
  if (read.kind === "redirect") redirect(read.url);
  if (read.kind === "show") {
    return (
      <div className="border-2 border-border bg-card p-5">
        <h1 className={APP_PAGE_TITLE}>This app can&apos;t be connected</h1>{" "}
        <p className="mt-3 text-base leading-relaxed">
          Its request doesn&apos;t match an app we know, so nothing was shared. Start again from the app.
        </p>
      </div>
    );
  }
  return <Consent request={read.request} />;
}
