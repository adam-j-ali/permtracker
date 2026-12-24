import { useId } from "react";
import type { BoldPictureName } from "@/lib/boldPictures";
import { BoldPicture } from "@/components/ui/bold-picture";
import { cn } from "@/lib/utils";

/**
 * One Settings section: its picture, a heading, at most one line saying what it's for,
 * then the controls. Sections are plain and divided by a line, so a page of
 * settings reads as one list, not a stack of boxes.
 */
export function SettingsCard({
  title,
  picture,
  description,
  headerRight,
  tone,
  children,
}: {
  title: string;
  /** What the section is about, so a tab of settings is found by eye. */
  picture?: BoldPictureName;
  description?: React.ReactNode;
  headerRight?: React.ReactNode;
  /** "danger" for the section that deletes the account */
  tone?: "danger";
  children: React.ReactNode;
}) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="space-y-5 border-t border-border pt-8 first:border-t-0 first:pt-0"
    >
      <div className="flex flex-wrap items-start gap-4">
        {picture ? <BoldPicture name={picture} framed className="w-16 shrink-0 sm:w-20" /> : null}{" "}
        <div className="min-w-48 flex-1 basis-0">
          <h2
            id={headingId}
            className={cn("font-heading text-xl font-bold", tone === "danger" ? "text-destructive-text" : "text-foreground")}
          >
            {title}
          </h2>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        {headerRight}
      </div>
      {children}
    </section>
  );
}

/** A section's placeholder while its data loads: the same shape, no box. */
export function SettingsCardSkeleton({ children }: { children: React.ReactNode }) {
  return <div className="space-y-3 border-t border-border pt-8 first:border-t-0 first:pt-0">{children}</div>;
}
