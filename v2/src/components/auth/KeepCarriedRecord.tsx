"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { recordIn, rememberCarriedRecord } from "@/lib/carriedCase";

/**
 * Keeps the case an address carries from "Add to my cases", on the sign-in pages and in the app, so it isn't lost
 * with the address: setup skipped or left, a reload, or sign-up finished in another tab (src/lib/carriedCase.ts).
 */
export function KeepCarriedRecord() {
  const pathname = usePathname();
  useEffect(() => {
    const record = recordIn(window.location.search);
    if (record) rememberCarriedRecord(record);
  }, [pathname]);
  return null;
}
