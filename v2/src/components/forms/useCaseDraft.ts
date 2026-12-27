"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import { useCaseDraftsOpen } from "@/hooks/useCaseDraftsOpen";
import { draftFor, draftKey, dropDraft, keepDraft, type CaseDraft } from "@/lib/forms/caseDraft";

/**
 * Keeps the case form's unsaved values in the tab while CASE_DRAFTS_OPEN is on, and holds the draft an earlier visit
 * left until the person takes it or discards it; nothing is written over it before then. `paused` while the form is
 * saving or signing out. Nothing is kept until someone has touched the form: the dates it works out on its own aren't
 * a half-entered case.
 */
export function useCaseDraft({ caseId, base, json, isDirty, paused }: { caseId?: string; base: string | null; json: string; isDirty: boolean; paused: boolean }) {
  const open = useCaseDraftsOpen();
  const profile = useQuery(api.users.currentUserProfile, open ? {} : "skip");
  const who = open ? (profile?.userId ?? null) : null;
  const key = draftKey(caseId);
  const [offer, setOffer] = useState<CaseDraft | null>(null);
  const [looked, setLooked] = useState(false);
  const touched = useRef(false);
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (!who || base === null || looked) return;
    setOffer(draftFor(key, who, base, Date.now()));
    setLooked(true);
  }, [who, base, key, looked]);

  useEffect(() => {
    // Whether it's changed is known a render after the change itself, so the two are remembered together: remembered by
    // its values alone, a form with a single change was never kept.
    const unsaved = isDirty ? json : null;
    if (!who || base === null || !looked || offer || paused || !touched.current || unsaved === last.current) return;
    last.current = unsaved;
    if (isDirty) keepDraft(key, { who, at: Date.now(), base, form: json });
    else dropDraft(key);
  }, [who, base, looked, offer, paused, isDirty, json, key]);

  return {
    offer,
    touch: useCallback(() => {
      touched.current = true;
    }, []),
    /** The draft taken or turned down: the form keeps its own from here. */
    settle: useCallback(() => setOffer(null), []),
    drop: useCallback(() => {
      dropDraft(key);
      setOffer(null);
    }, [key]),
  };
}
