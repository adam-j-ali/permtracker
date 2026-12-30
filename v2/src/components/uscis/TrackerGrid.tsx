import { IntentLink } from "@/components/ui/intent-link";

import { keepWhole } from "@/components/ui/keep-whole";
import { FORM_FACES, trackerHref, trackerName, TRACKER_FORMS } from "@/lib/uscisFormFaces";
import { CARD_TITLE } from "@/lib/pageTitle";

/** Every form's own case status tracker in one short grid, leaving out the page's own. */
export function TrackerGrid({ current, className = "" }: { current?: string; className?: string }) {
  return (
    <nav aria-labelledby="trackers-title" className={className}>
      <h2 id="trackers-title" className={CARD_TITLE}>
        Case status by form
      </h2>{" "}
      <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 [&>*]:min-w-0">
        {TRACKER_FORMS.filter((f) => f !== current).map((f) => (
          <li key={f}>
            <IntentLink href={trackerHref(f)!} className="flex h-full min-h-11 flex-col border-2 border-border bg-card px-3 py-2 hover:border-foreground hover:bg-tint">
              <span className="text-base font-bold leading-snug">{keepWhole(trackerName(f))}</span>{" "}
              <span className="text-sm text-soft max-sm:hidden">{keepWhole(FORM_FACES[f]!.called)}</span>
            </IntentLink>{" "}
          </li>
        ))}
      </ul>
    </nav>
  );
}
