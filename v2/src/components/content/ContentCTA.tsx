import { IntentLink } from "@/components/ui/intent-link";

import { StageClosingBox, StageRoad } from "@/components/tools/StageNextStep";
import { PAST_PERM, STAGE_LINKS, type Stage } from "@/lib/stageLinks";

/**
 * The end of every article: the next step for the two people who read them.
 *
 * Most readers are waiting on a case, so the box for the article's step leads (src/lib/stageLinks.ts): a PERM case's
 * status, an estimated date and an email when it moves; a USCIS receipt past PERM; the bulletin's alert on the green
 * card line; the consulates abroad. Then the road around the step: the step before, the next and the step's tool.
 * People who file cases get a second, smaller door to the attorney page, which explains the app before asking for an
 * account; it's left off past PERM, where the deadline tracker isn't the reader's next step.
 *
 * It used to be one "Get Started Free" button to /signup under a sentence
 * about checking a case number, which sent people waiting on their own case
 * into a caseload manager built for attorneys.
 */
export default function ContentCTA({ stage = "perm", url = "" }: { stage?: Stage; url?: string }) {
  // The step's own alert: what this article's reader would want to hear about.
  const { alert } = STAGE_LINKS[stage];
  return (
    // On the page's own ground: the box's foot is the tint, and on a tinted band the box looked open at the bottom.
    <section className="border-y-2 border-border bg-background">
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-8 sm:py-12">
        <StageClosingBox stage={stage} source="article-end" />{" "}
        <p className="mt-4 text-base text-soft">
          Rather not keep checking?{" "}
          <IntentLink href={alert.href} className="link inline-flex min-h-11 items-center font-semibold">
            {alert.label}
          </IntentLink>
        </p>{" "}
        <StageRoad stage={stage} pathname={url} className="mt-10" alertSaid />{" "}
        {PAST_PERM.has(stage) ? null : (
          <p className="mt-6 text-base text-soft">
            File PERM cases for clients or your company?{" "}
            <IntentLink href="/for-attorneys" className="link">
              See the free deadline tracker
            </IntentLink>
            .
          </p>
        )}{" "}
        {/* The weekly digest's one door from the articles: its form sits on the alerts page (#digest), not here, so
            the step's own box above stays the article's one box. */}
        <p className="mt-4 text-base text-soft">
          Every Tuesday: where DOL&apos;s queue stands, what the visa bulletin moved and the rules on their way.{" "}
          <IntentLink href="/perm-case-alerts#digest" className="link">
            Get the weekly digest by email
          </IntentLink>
          .
        </p>
      </div>
    </section>
  );
}
