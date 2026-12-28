import type { ReactNode } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import { PhoneFold, type ShutOn } from "@/components/ui/phone-fold";

/**
 * An alert form's choices: open, or shut behind a line that names them (on a phone or at every width), so a reader who
 * has already picked is asked only for their email, and sees what they're signing up for.
 */
export function Choices({ shutOn, picked, change, children }: {
  shutOn: ShutOn | null;
  /** What the choices are now, in a few words. */
  picked: string;
  /** What the fold under it lets them change. */
  change: string;
  children: ReactNode;
}) {
  if (!shutOn) return <>{children}</>;
  return (
    <PhoneFold
      phoneOnly
      plain
      shutOn={shutOn}
      className="mt-3"
      title={
        <span className="min-w-0 flex-1 py-1">
          <span className="block font-bold">{keepWhole(picked)}</span>{" "}
          <span className="block text-sm leading-snug text-soft">{keepWhole(change)}</span>
        </span>
      }
    >
      {children}
    </PhoneFold>
  );
}
