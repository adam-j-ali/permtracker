/**
 * Follow an employer's H-1B filings by email, on its page beside its LCAs. Draws nothing until the follow is open
 * (H1B_FOLLOW_OPEN on Convex, convex/lib/h1bFollow.ts) and nothing when that can't be read: the page never fails for it.
 */
import { H1B_FOLLOW_PROMISE } from "@convex/lib/h1bFollow";

import { api } from "../../../convex/_generated/api";
import { EmployerFollowForm } from "@/components/employers/EmployerFollowForm";
import { KeepWhole } from "@/components/ui/keep-whole";
import { queryStatic } from "@/lib/convexStatic";
import { softFail } from "@/lib/softRead";

export async function H1bFollow({ slug, revalidate }: { slug: string; revalidate: number }) {
  const open = await queryStatic(api.employerAlerts.h1bOpen, {}, revalidate).catch(softFail("H1bFollow.h1bOpen", false));
  if (!open) return null;
  return (
    <section id="follow-h1b" className="mt-8 scroll-mt-28 border-2 border-border bg-card p-5 shadow-hard print:hidden sm:p-6">
      <h3 className="font-heading text-xl font-bold">
        <KeepWhole>Follow its H-1B filings</KeepWhole>
      </h3>{" "}
      <p className="mb-4 mt-2 max-w-2xl text-base leading-relaxed">
        <KeepWhole>{H1B_FOLLOW_PROMISE}</KeepWhole>
      </p>{" "}
      <div className="max-w-2xl">
        <EmployerFollowForm slug={slug} source="employer-page-h1b" kind="h1b" />
      </div>
    </section>
  );
}
