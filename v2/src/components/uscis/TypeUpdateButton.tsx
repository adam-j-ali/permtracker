"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import type { Id } from "@convex/_generated/dataModel";

const TypeAccountUpdate = dynamic(() => import("@/components/uscis/TypeAccountUpdate").then((m) => m.TypeAccountUpdate), { ssr: false });

/** Opens the form that types an account update in (TypeAccountUpdate), in place. */
export function TypeUpdateButton({ caseId, receipts }: { caseId: Id<"cases">; receipts: readonly { number: string; thing: string }[] }) {
  const [open, setOpen] = useState(false);
  if (receipts.length === 0) return null;
  if (open) return <TypeAccountUpdate caseId={caseId} receipts={receipts} onDone={() => setOpen(false)} />;
  return (
    <button type="button" onClick={() => setOpen(true)} className="link inline-flex min-h-11 items-center text-left text-base">
      Type an update in
    </button>
  );
}
