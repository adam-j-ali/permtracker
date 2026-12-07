"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarCheckIcon } from "@phosphor-icons/react";

import { InterviewEstimateAnswer } from "@/components/consular/InterviewEstimate";
import { keepWhole } from "@/components/ui/keep-whole";
import { estimateScheduling, type SchedulingReading } from "@/lib/consular/interviewEstimate";
import { IV_CATEGORY_LABEL, type IvCategory } from "@/lib/consular/scheduling";
import { dataFetch } from "@/lib/net/dataFetch";
import { CONSULAR_DETAILS_OPEN, isFamilyBased } from "@/lib/perm";

import type { CaseDetailData } from "./case-detail-types";

/** What /api/consular-scheduling answers for one consulate. */
interface PostScheduling {
  name: string;
  readings: Record<IvCategory, SchedulingReading[]>;
  pausedSince: string | null;
}

/** The kind of case State's scheduling table reads the case under: an immediate relative is its own column. */
function ivKindOf(caseData: CaseDetailData): IvCategory {
  if (!isFamilyBased(caseData)) return "employment";
  return caseData.familyCategory === "IR" ? "immediate" : "family";
}

/**
 * A consular case's own interview estimate: the month NVC is scheduling at the case's consulate (State's IV
 * Scheduling Status Tool, read for the site's consulate pages) against the month the case became documentarily
 * complete (src/lib/consular/interviewEstimate.ts). It needs the consulate, which a case keeps only once the Privacy
 * Policy names it (CONSULAR_DETAILS_OPEN), and the documentarily complete date. The post's history is read in the
 * browser from an aggregate route that takes no case data.
 */
export function ConsularInterviewEstimateCard({ caseData }: { caseData: CaseDetailData }) {
  const post = CONSULAR_DETAILS_OPEN ? caseData.consularPost : undefined;
  const complete = caseData.nvcDocumentarilyCompleteDate;
  const [scheduling, setScheduling] = useState<PostScheduling | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!post || !complete) return;
    let live = true;
    setFailed(false);
    dataFetch(`/api/consular-scheduling?post=${encodeURIComponent(post)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`consular scheduling ${r.status}`);
        const body = (await r.json()) as { ok: boolean } & Partial<PostScheduling>;
        if (!body.ok || !body.readings || !body.name) throw new Error("consular scheduling: no readings");
        if (live) setScheduling({ name: body.name, readings: body.readings, pausedSince: body.pausedSince ?? null });
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [post, complete]);

  if (!post) return null;
  const kind = ivKindOf(caseData);
  const caseMonth = complete ? complete.slice(0, 7) : "";
  const postHref = `/consular-posts/${post}`;

  return (
    <section aria-label="Your interview" className="detail-card">
      <div className="detail-card-head ch-consular">
        <h2 className="flex items-center gap-1.5">
          <CalendarCheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Your interview
        </h2>{" "}
        <Link href={postHref} className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
          {scheduling?.name ?? post}
        </Link>
      </div>
      <div className="space-y-3 p-4 text-sm">
        {!complete ? (
          <p className="text-soft">
            {keepWhole("Add the day the case was documentarily complete in the case form to see when NVC should schedule the interview.")}
          </p>
        ) : failed ? (
          <p className="text-data-warn-ink">The consulate&rsquo;s scheduling couldn&rsquo;t be read just now. Try again in a minute.</p>
        ) : scheduling ? (
          <InterviewEstimateAnswer
            estimate={estimateScheduling(scheduling.readings[kind], caseMonth)}
            post={scheduling.name}
            kindWords={IV_CATEGORY_LABEL[kind].toLowerCase()}
            caseMonth={caseMonth}
            pausedSince={scheduling.pausedSince}
            reportsHref={`${postHref}#reported-steps-h`}
          />
        ) : (
          <p className="text-soft">Reading the consulate&rsquo;s scheduling&hellip;</p>
        )}
      </div>
    </section>
  );
}
