import { Fragment } from "react";

import { cn } from "@/lib/utils";
import { NewTabLink } from "@/components/ui/new-tab-link";

/**
 * A case's number or code where the public site has a page for it: a link that opens a new tab, so the case stays on
 * screen. Plain text when there's no page (a typo, an internal reference), and "-" when there's no value. A case or
 * receipt number is `isPrivate`, so the privacy mask blurs it (src/lib/privacyMask.ts); a job code isn't.
 */
export function PublicNumber({
  value,
  href,
  className,
  isPrivate = false,
}: {
  value: string | null | undefined;
  href: string | null;
  className?: string;
  isPrivate?: boolean;
}) {
  if (!value) return <>-</>;
  // In a narrow cell a long number breaks after a hyphen, never inside its digits.
  const whole = value.split("-").map((part, i) => (
    <Fragment key={i}>
      {i > 0 ? (
        <>
          -<wbr />
        </>
      ) : null}
      {part}
    </Fragment>
  ));
  // A receipt has no hyphen to break at, so its row gives it the room (.whole-number, globals.css).
  const kept = value.includes("-") ? className : cn("whole-number", className);
  const shown = isPrivate ? <span data-private>{whole}</span> : whole;
  if (!href) return <span className={kept}>{shown}</span>;
  return (
    <NewTabLink href={href} className={cn("relative z-20", kept)}>
      {shown}
    </NewTabLink>
  );
}
