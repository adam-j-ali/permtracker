"use client";

import dynamic from "next/dynamic";
import { useState, type ReactNode } from "react";
import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import { BUTTON_WRAPS, buttonVariants } from "@/components/ui/button";
import { analytics } from "@/lib/analytics";
import { cn } from "@/lib/utils";

const AccountPasteDialog = dynamic(() => import("@/components/cases/AccountPasteDialog"), { ssr: false });

/** Opens the account reader over the page it's on (AccountPasteDialog). Nothing shows while saving a paste is closed. */
export function AccountPasteButton({ from, asButton = false, className, children }: { from: "case" | "home" | "settings" | "cases"; asButton?: boolean; className?: string; children: ReactNode }) {
  const canSave = useQuery(api.uscisAccountReads.pasteSaveIsOpen);
  const [open, setOpen] = useState(false);
  if (canSave !== true) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          analytics.capture("account_paste_opened", { from });
        }}
        className={asButton ? cn(buttonVariants({ variant: "outline" }), BUTTON_WRAPS, className) : cn("link inline-flex min-h-11 items-center text-left", className)}
      >
        {children}
      </button>
      {open ? <AccountPasteDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}
