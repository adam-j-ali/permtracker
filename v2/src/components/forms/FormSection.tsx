"use client";

import * as React from "react";
import { CheckCircleIcon as CheckCircle2, WarningCircleIcon as AlertCircle } from "@phosphor-icons/react";
import { BoldPicture } from "@/components/ui/bold-picture";
import type { BoldPictureName } from "@/lib/boldPictures";
import { cn } from "@/lib/utils";

export type SectionStatus = "complete" | "incomplete" | "has-errors" | undefined;

export interface FormSectionProps {
  /**
   * Section title
   */
  title: string;

  /**
   * Section completion status
   */
  status?: SectionStatus;

  /**
   * Additional CSS classes
   */
  className?: string;

  /** The section's own picture, beside its title. */
  picture?: BoldPictureName;

  /**
   * Section content
   */
  children: React.ReactNode;
}

/**
 * A form section that is always open: the same tinted panel and heading as
 * the collapsible ones, so the first section and the rest look alike.
 */
export function FormSection({ title, status, picture, className, children }: FormSectionProps) {
  return (
    <section
      className={cn(
        "border-2 border-transparent bg-tint",
        status === "has-errors" && "border-destructive",
        className
      )}
    >
      <div className="flex items-center gap-4 p-4">
        {picture ? <BoldPicture name={picture} flat framed eager className="w-14 shrink-0 p-1 sm:w-16" /> : null}{" "}
        <h2 className="min-w-0 break-words font-heading text-lg font-bold">{title}</h2>
        {status === "complete" && <CheckCircle2 className="size-5 shrink-0 text-primary-text" aria-label="Complete" role="img" />}
        {status === "has-errors" && <AlertCircle className="size-5 shrink-0 text-destructive" aria-label="Has errors" role="img" />}
      </div>
      <div className="space-y-4 border-t border-border p-4">{children}</div>
    </section>
  );
}
