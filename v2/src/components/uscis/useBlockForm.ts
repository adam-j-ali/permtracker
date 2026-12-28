"use client";

import { useEffect, useState } from "react";

/** The event a form choice on a block's card sends, so the rest of the page follows it: its detail is the first form picked. */
export const BLOCK_FORM_EVENT = "pt-block-form";

/** The form picked on a block's card: from the address (#form=I-485), then from each choice; "all" for every form. */
export function useBlockForm(): string {
  const [form, setForm] = useState("all");
  useEffect(() => {
    const m = /(?:^|[#&])form=([A-Za-z0-9-]+)/.exec(window.location.hash);
    if (m?.[1]) setForm(m[1].toUpperCase());
    const on = (e: Event) => setForm(String((e as CustomEvent<string>).detail || "all"));
    window.addEventListener(BLOCK_FORM_EVENT, on);
    return () => window.removeEventListener(BLOCK_FORM_EVENT, on);
  }, []);
  return form;
}
