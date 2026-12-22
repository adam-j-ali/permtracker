"use client";

import { useEffect, useRef, useState } from "react";

import { inquiryAsks, stepInquiry, type InquiryAsk, type PostedCutoffs, type StepInquiry } from "@/lib/caseInquiry";
import { dataFetch } from "@/lib/net/dataFetch";
import { easternDay } from "@/lib/time";

type Got = PostedCutoffs | "unreadable";


/**
 * The route an ask reads: its form, category and office, never its receipt date. Kept here, beside the one fetch that
 * asks it, so a page that only borrows caseInquiry's types (an embed on another site) never names the checked route.
 */
export function inquiryHref(ask: Pick<InquiryAsk, "form" | "category" | "office" | "fieldOffice">): string {
  const q = new URLSearchParams({ form: ask.form });
  if (ask.category) q.set("category", ask.category);
  if (ask.office) q.set("office", ask.office);
  if (ask.fieldOffice) q.set("field", ask.fieldOffice);
  return `/api/uscis-inquiry?${q.toString()}`;
}
/** An answer is the route's own shape, or the read counts as failed. */
function isCutoffs(body: unknown): body is PostedCutoffs {
  const b = body as Partial<PostedCutoffs> | null;
  return !!b && b.ok === true && typeof b.published === "string" && typeof b.posted === "boolean" && Array.isArray(b.rows);
}

/**
 * Whether each pending USCIS step of a saved case can be asked about yet (src/lib/caseInquiry.ts). Each step's posted
 * row is read from /api/uscis-inquiry by its form, category and office, once per row however many steps share it;
 * the case's receipt dates stay in the page. A read that fails answers "couldn't be read" on its step. Nothing for a
 * case with no step to ask about, and nothing while the rows are on their way.
 */
export function useCaseInquiries(c: Record<string, unknown> | null | undefined): StepInquiry[] {
  // Today, Eastern, read once when the part mounts: the clock is never read while rendering.
  const [today] = useState(() => easternDay(Date.now()));
  const [got, setGot] = useState<Record<string, Got>>({});
  const asked = useRef(new Set<string>());
  const mounted = useRef(false);
  const asks = c ? inquiryAsks(c, today) : [];
  const key = [...new Set(asks.map(inquiryHref))].join(" ");

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!key) return;
    // A row already asked for isn't asked again when the case changes; an answer still on its way lands either way.
    for (const href of key.split(" ")) {
      if (asked.current.has(href)) continue;
      asked.current.add(href);
      dataFetch(href)
        .then(async (r) => {
          const body: unknown = r.ok ? await r.json() : null;
          if (!isCutoffs(body)) throw new Error(`uscis-inquiry ${r.status}`);
          if (mounted.current) setGot((g) => ({ ...g, [href]: body }));
        })
        .catch(() => {
          if (mounted.current) setGot((g) => ({ ...g, [href]: "unreadable" }));
          // Asked again the next time the case changes, rather than never.
          asked.current.delete(href);
        });
    }
  }, [key]);

  return asks.flatMap((a) => {
    const s = stepInquiry(a, got[inquiryHref(a)], today);
    return s ? [s] : [];
  });
}
