import { useId } from "react";
import { BoldPicture } from "@/components/ui/bold-picture";
import type { BoldPictureName } from "@/lib/boldPictures";
import { cn } from "@/lib/utils";
import { CARD_TITLE } from "@/lib/pageTitle";

/**
 * One Settings section: a heading, at most one line saying what it's for,
 * then the controls. A tab's first section opens on a picture of what it sets. Sections are plain and divided by a line, so a page of
 * settings reads as one list, not a stack of boxes.
 */
export function SettingsCard({
  title,
  description,
  headerRight,
  tone,
  picture,
  boxed = false,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  headerRight?: React.ReactNode;
  /** "danger" for the section that deletes the account */
  tone?: "danger";
  /** The tab's own picture, on its first section only */
  picture?: BoldPictureName;
  /** Its own card, where a tab holds several subjects */
  boxed?: boolean;
  children: React.ReactNode;
}) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className={boxed ? "space-y-5 border-2 border-border bg-card p-4 sm:p-6" : "space-y-5 border-t border-border pt-8 first:border-t-0 first:pt-0"}
    >
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-48 flex-1 basis-0">
          <h2
            id={headingId}
            className={cn(CARD_TITLE, tone === "danger" ? "text-destructive-text" : "text-foreground")}
          >
            {title}
          </h2>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        {headerRight}
        {picture ? <BoldPicture name={picture} framed eager className="w-20 sm:w-28" /> : null}
      </div>
      {children}
    </section>
  );
}

/** A section's placeholder while its data loads: the same shape, no box. */
export function SettingsCardSkeleton({ children }: { children: React.ReactNode }) {
  return <div className="space-y-3 border-t border-border pt-8 first:border-t-0 first:pt-0">{children}</div>;
}
