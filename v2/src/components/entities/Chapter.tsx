import type { ReactNode } from "react";

import { PageSection } from "@/components/data/PageSection";
import { cn } from "@/lib/utils";

/**
 * One named part of a long entity page: a page section whose id the "On this
 * page" row links to.
 */
export function Chapter({
  id,
  title,
  dek,
  children,
  className,
  foldOnPhone = false,
  foldLine,
  foldOnWide = false,
}: {
  id: string;
  title: string;
  dek?: ReactNode;
  children: ReactNode;
  className?: string;
  foldOnPhone?: boolean;
  /** With `foldOnPhone`: what's inside, under the closed heading. */
  foldLine?: string;
  /** With `foldLine`: shut on a computer too. */
  foldOnWide?: boolean;
}) {
  return (
    // html already pads anchors by the header; this adds the sticky part bar (about 52px).
    <PageSection id={id} title={title} lede={dek} className={cn("scroll-mt-14", className)} foldOnPhone={foldOnPhone} foldLine={foldLine} foldOnWide={foldOnWide}>
      {children}
    </PageSection>
  );
}
