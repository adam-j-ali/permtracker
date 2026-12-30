import { Suspense, type ReactNode } from "react";

import { LoadingPage } from "@/components/ui/loading-page";

import { CASE_STATUS_FRAME, LookupSkeleton } from "./CaseStatusShell";
import { LoadingHead, LoadingHeadBlank } from "./LoadingHead";

/**
 * The one public segment that keeps a loading boundary, and the boundary is
 * segment-local ON PURPOSE. A group-level one made Next stream a 200 before
 * notFound() could run (soft 404s on junk entity slugs), and it was a home
 * skeleton on every data page. This page renders per request (a live lookup),
 * so a visitor deserves feedback, and an unknown case renders its own
 * explanation at 200.
 *
 * It renders exactly what the page renders while the answer streams: the same
 * frame, heading and reservation. So the loading state and the page's first paint are one
 * picture, and the only change a reader sees is the answer arriving.
 *
 * Next PRERENDERS this loading state at build time, where there is no URL, so
 * the head that reads the number sits in a boundary of its own. The boundary
 * holds the whole frame: with the skeleton outside it, swapping the head moved
 * the skeleton up, and visitors saw the page jump. The fallback is the head
 * without the box (what a number's page looks like), so nothing changes size
 * when the number arrives. Without a boundary the build fails ("useSearchParams
 * should be wrapped in a suspense boundary"), as the first deploy did.
 */
function Loading({ head }: { head: ReactNode }) {
  return (
    <div className={CASE_STATUS_FRAME}>
      <div className="pt-10 sm:pt-12" />
      {head}
      <div className="mt-8">
        <LookupSkeleton />
      </div>
    </div>
  );
}

export default function CaseStatusLoading() {
  return (
    <LoadingPage>
      <Suspense fallback={<Loading head={<LoadingHeadBlank />} />}>
        <Loading head={<LoadingHead />} />
      </Suspense>
    </LoadingPage>
  );
}
