"use client";

/**
 * Sends the browser's note of how it found the site to a new account, once (convex/foundUs.ts). The note exists only
 * in a browser allowed to keep one, so a browser with analytics off, or one that said no, has nothing to send.
 */
import { useEffect, useRef } from "react";
import { useMutation } from "convex/react";

import { api } from "@convex/_generated/api";
import type { Doc } from "@convex/_generated/dataModel";
import { isNewAccount } from "@convex/lib/visit";
import { analyticsOffHere } from "@/lib/analytics";
import { markVisitSent, visitRecord } from "@/lib/foundUs";
import { inBackground } from "@/lib/saveGuard";
import { captureError } from "@/lib/sentry";
import { VISIT_LINKS_ON } from "@/lib/visitLinks";

export function useKeepFoundUs(
  profile: Doc<"userProfiles"> | null | undefined,
  isExcluded: boolean | undefined,
  linksOn: boolean = VISIT_LINKS_ON,
): void {
  const saveVisit = useMutation(api.foundUs.saveVisit);
  const tried = useRef(false);
  useEffect(() => {
    if (!linksOn || !profile || isExcluded !== false || tried.current) return;
    if (profile.foundUs?.firstDay || !isNewAccount(profile.createdAt, Date.now()) || analyticsOffHere()) return;
    const record = visitRecord();
    if (!record) return;
    tried.current = true;
    // A failed save keeps the note for the next load.
    inBackground(saveVisit(record))
      .then(markVisitSent)
      .catch((error) => captureError(error, { operation: "useKeepFoundUs" }));
  }, [profile, isExcluded, saveVisit, linksOn]);
}
