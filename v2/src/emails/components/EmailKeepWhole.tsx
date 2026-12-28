/**
 * Text with every program or form name (I-140, I-485, H-1B, ETA-9089) and every DOL case or phone number in a no-wrap span, so
 * a line never ends on "I-" with "485" on the next. The email form of the site's KeepWhole (src/components/ui/keep-whole.tsx): the same
 * rule (src/lib/programNames.ts), with the style inline because email clients drop class names. The words are
 * unchanged.
 *
 * @module
 */

import { Fragment } from "react";

import { programNameRuns } from "../../lib/programNames";

const NOWRAP = { whiteSpace: "nowrap" as const };

/** A DOL case number or a phone number, whose hyphens a phone would break at. The group makes `split` keep it, at the odd places. */
const HYPHENED_NUMBER = /\b((?:JO-)?[A-Z]{1,2}-\d{3}-\d{5}-\d{6}|\d{3}-\d{3}-\d{4})\b/;

export function EmailKeepWhole({ children }: { children: string }) {
  const runs = children.split(HYPHENED_NUMBER).flatMap((text, i) => (i % 2 === 1 ? [{ text, name: true }] : programNameRuns(text)));
  if (!runs.some((r) => r.name)) return <>{children}</>;
  return (
    <>
      {runs.map((r, i) =>
        r.name ? (
          <span key={i} style={NOWRAP}>
            {r.text}
          </span>
        ) : (
          <Fragment key={i}>{r.text}</Fragment>
        ),
      )}
    </>
  );
}
