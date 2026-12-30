import type { Metadata } from "next";
import { ViewTransition } from "react";
import { CaseDetailPageClient } from "./CaseDetailPageClient";
import { CaseCorpus } from "@/components/app/CaseCorpus";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Case details",
    robots: { index: false, follow: false },
  };
}

interface Props {
  params: Promise<{ id: string }>;
}

export default function CaseDetailPage({ params }: Props) {
  return (
    <CaseCorpus page="cases/[id]/page" stream>
      <ViewTransition update="none">
        <CaseDetailPageClient params={params} />
      </ViewTransition>
    </CaseCorpus>
  );
}
