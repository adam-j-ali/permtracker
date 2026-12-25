/**
 * Follow a court by email, on its page under its figures. Draws nothing until the follow is open (COURT_FOLLOW_OPEN on
 * Convex, convex/lib/courtFollow.ts) and nothing when that can't be read: the page never fails for it.
 */
import { COURT_FOLLOW_PROMISE } from "@convex/lib/courtFollow";

import { api } from "../../../convex/_generated/api";
import { EmployerFollowForm } from "@/components/employers/EmployerFollowForm";
import { queryStatic } from "@/lib/convexStatic";
import { softFail } from "@/lib/softRead";
import { CARD_TITLE } from "@/lib/pageTitle";

export async function CourtFollow({ slug, revalidate }: { slug: string; revalidate: number }) {
  const open = await queryStatic(api.employerAlerts.courtOpen, {}, revalidate).catch(softFail("CourtFollow.courtOpen", false));
  if (!open) return null;
  return (
    <section id="follow-court" aria-labelledby="follow-court-title" className="mt-8 max-w-3xl scroll-mt-28 border-2 border-border bg-card p-5 shadow-hard print:hidden sm:p-6">
      <h2 id="follow-court-title" className={CARD_TITLE}>
        Follow this court
      </h2>{" "}
      <p className="mb-4 mt-2 max-w-2xl text-base leading-relaxed">{COURT_FOLLOW_PROMISE}</p>{" "}
      <div className="max-w-2xl">
        <EmployerFollowForm slug={slug} source="court-page" kind="court" />
      </div>
    </section>
  );
}
