import { LoadingPage } from "@/components/ui/loading-page";

import { DECISIONS_FRAME, DecisionsHead, DecisionsSkeleton } from "./DecisionsShell";

/**
 * What a tap on a link to /uscis-decisions shows at once: the page's own frame, heading and skeleton (DecisionsShell.tsx),
 * the same picture the page draws while its numbers stream, so the reader sees the page arrive rather than the old one
 * stand. The page renders per request (it reads the address), so it isn't prerendered, and it never calls notFound(),
 * so this boundary can't turn a missing page into a soft 404.
 */
export default function DecisionsLoading() {
  return (
    <LoadingPage>
      <div className={DECISIONS_FRAME}>
        <div className="pt-10 sm:pt-12" />
        <DecisionsHead loading />{" "}
        <DecisionsSkeleton />
      </div>
    </LoadingPage>
  );
}
