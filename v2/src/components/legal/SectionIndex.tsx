import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { cn } from "@/lib/utils";

import { OpenOnHash } from "./OpenOnHash";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * A jump list for a long legal page.
 *
 * WHY THIS AND NOT A TRIM. The privacy policy runs 19 numbered sections and
 * about 1,500 words, terms runs 18 and about 1,850, and neither had a single
 * anchor: the only way to reach section 14 was to scroll past thirteen. On
 * these pages the text IS the product and cutting it would be wrong, so the
 * fix is structure. Someone arriving to check one thing (what happens to their
 * data, how to delete an account) gets there in one click.
 *
 * The list is derived from the same array the headings are rendered from, so a
 * new section cannot appear on the page and be missing from the index.
 *
 * The headings land below the fixed header through `scroll-padding-top` on
 * the page (globals.css), the one offset every anchor on the site uses.
 */

export interface LegalSection {
  /** The anchor, and the fragment in the URL. */
  id: string;
  /** The heading text, exactly as the section prints it. */
  title: string;
}

export function SectionIndex({
  sections,
  label = "On this page",
  side = false,
}: {
  sections: readonly LegalSection[];
  label?: string;
  /**
   * Beside the text on a wide page (SplitColumns): one column of entries, and no taller than the window, so the
   * whole list stays in reach while the text scrolls. On a phone it sits above the text as before.
   */
  side?: boolean;
}) {
  if (sections.length === 0) return null;
  return (
    <nav
      aria-label={label}
      className={cn(
        // Beside the text it's a plain outlined list: tinted with a hard shadow it outweighed the page it indexes.
        side
          ? "border-2 border-border bg-card p-4 @[56rem]:max-h-[calc(100dvh-8rem)] @[56rem]:overflow-y-auto"
          : "mt-8 bg-tint p-5 border-2 shadow-hard border-border",
      )}
    >
      <OpenOnHash />
      <p className="text-sm font-bold text-muted-foreground">
        {label}
      </p>{" "}
      <ol className={cn("mt-3 grid grid-cols-1 gap-x-6 gap-y-1 [&>*]:min-w-0", side ? "sm:grid-cols-2 @[56rem]:grid-cols-1" : "sm:grid-cols-2")}>
        {sections.map((s) => (
          // A Fragment with a trailing space, not a bare <li>. React renders
          // array items with NOTHING between them, so 19 list items reached the
          // DOM as "1. Introduction2. Information We Collect3. How We Use...",
          // and Google has reproduced exactly that shape in a live listing.
          // Caught by the rendered sweep after the source gate passed, which is
          // the documented reason the rendered one is the authoritative check.
          <Fragment key={s.id}>
            <li>
              <IntentLink
                href={`#${s.id}`}
                className="link inline-flex min-h-[44px] items-center text-base"
              >
                {keepWhole(s.title)}
              </IntentLink>
            </li>{" "}
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}
