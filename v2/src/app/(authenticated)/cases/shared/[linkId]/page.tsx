import type { Metadata } from "next";

import { CaseCorpus } from "@/components/app/CaseCorpus";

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
export default function SharedCasePage({ params }: Props) {
  return (
    <CaseCorpus page="cases/shared/page">
      <SharedCasePageClient params={params} />
    </CaseCorpus>
  );
}
