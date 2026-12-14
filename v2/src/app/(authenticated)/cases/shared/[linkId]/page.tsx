import type { Metadata } from "next";

import { CaseCorpusProvider } from "@/components/app/CaseCorpusProvider";
import { getAppCaseCorpus } from "@/lib/db/appCaseCorpus";
import { softFail } from "@/lib/softRead";

import { SharedCasePageClient } from "./SharedCasePageClient";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Shared case",
    robots: { index: false, follow: false },
  };
}

interface Props {
  params: Promise<{ linkId: string }>;
}

/** A case another account keeps for this one and shared with it, read-only (convex/clientCaseLinks.ts). */
export default async function SharedCasePage({ params }: Props) {
  // The estimate corpus the case page reads, so the road shows the same estimates here. Null on failure: the road
  // still renders, without its estimate lines.
  const corpus = await getAppCaseCorpus().catch(softFail("cases/shared/page.getAppCaseCorpus", null));
  return (
    <CaseCorpusProvider corpus={corpus}>
      <SharedCasePageClient params={params} />
    </CaseCorpusProvider>
  );
}
