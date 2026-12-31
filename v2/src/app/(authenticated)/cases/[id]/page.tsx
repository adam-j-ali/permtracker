import type { Metadata } from "next";
import { Suspense, ViewTransition } from "react";
import { CaseDetailPageClient } from "./CaseDetailPageClient";
import { CaseCorpus } from "@/components/app/CaseCorpus";
import { FirstReadsProvider } from "@/components/app/FirstReads";
import { readFirstScreen } from "@/lib/firstReads";
import { api } from "@convex/_generated/api";
import { CaseDetailSkeleton } from "./CaseDetailSkeleton";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Case details",
    robots: { index: false, follow: false },
  };
}

interface Props {
  params: Promise<{ id: string }>;
}

// Rendered for each request, never stored: it carries the person's own first read (lib/firstReads.ts).
export const dynamic = "force-dynamic";

export default function CaseDetailPage({ params }: Props) {
  // Not awaited, and it never rejects: the case the page's opening draws while the live one loads (CaseOpening).
  const first = params.then(({ id }) => readFirstScreen(
    { managing: [api.cases.get, api.teamCases.people], waiting: [api.cases.get] },
    { "cases:get": { id }, "teamCases:people": { caseId: id } },
  ));
  return (
    <CaseCorpus page="cases/[id]/page" stream>
      <Suspense fallback={<CaseDetailSkeleton />}>
        <FirstReadsProvider reads={first}>
          <ViewTransition update="none">
            <CaseDetailPageClient params={params} />
          </ViewTransition>
        </FirstReadsProvider>
      </Suspense>
    </CaseCorpus>
  );
}
