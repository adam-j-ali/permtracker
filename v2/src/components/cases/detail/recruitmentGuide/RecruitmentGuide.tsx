"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import type { Id } from "@convex/_generated/dataModel";
import { GUIDE_PAGES, guidePage, type GuidePageKey } from "@/lib/recruitment/guide";

import { useGuideAddress } from "./useGuideAddress";

/** The case form's fields come with it, so they load only once someone opens the guide. */
const GuidePanel = dynamic(() => import("./GuidePanel").then((m) => m.GuidePanel), { ssr: false });

export const RECRUITMENT_GUIDE = "recruitment";

/**
 * The recruitment guide over a person's own case, open while the address names it. A step back out of it with days
 * typed and not saved keeps the panel on screen until the person says whether to leave them.
 */
export function RecruitmentGuide({ caseId, caseData }: { caseId: Id<"cases">; caseData: Record<string, unknown> }) {
  const { at, open, close } = useGuideAddress(RECRUITMENT_GUIDE);
  const [unsaved, setUnsaved] = useState(false);
  const asked: GuidePageKey | null = at === null ? null : (guidePage(at) ?? GUIDE_PAGES[0]!).key;
  const [last, setLast] = useState(asked);
  if (asked && asked !== last) setLast(asked);
  const shown = asked ?? (unsaved ? last : null);
  if (!shown) return null;
  return <GuidePanel caseId={caseId} caseData={caseData} at={shown} backedOut={!asked} onOpen={open} onClose={close} onUnsaved={setUnsaved} />;
}
