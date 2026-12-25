import { CaseLookupForm } from "@/components/tools/CaseLookupForm";
import { CasePromises } from "@/components/tools/CasePromises";
import { cn } from "@/lib/utils";
import { CARD_TITLE } from "@/lib/pageTitle";

/**
 * The next-step box as it was before the one box (Dec 9 2026), for a page framed on another site: the one box's
 * suggestions read a route behind Cloudflare's browser check, which a frame on another site can't pass
 * (scripts/test_data_routes.py follows the imports). Everywhere else uses CaseNextStep.
 */
/**
 * The one next step for someone waiting on a case, on the pages they land on
 * before they reach the case page: an employer's page, a law firm's, an
 * article. Most of them came with one question (when is MY case decided), and
 * the answer is the case page, which gives DOL's live status, an estimated
 * date and an email alert when the status moves.
 *
 * It asks in the page's own terms ("Waiting on a case with Adobe Inc.?") and
 * offers a way in without the number, because many people waiting never saw
 * their receipt: the attorney filed it.
 */
export interface PlainCaseNextStepProps {
  /** The question, in the page's own terms. */
  question: string;
  /** Where "Don't have the number?" goes. Defaults to the employer search. */
  searchHref?: string;
  searchLabel?: string;
  /** On an employer's page, its name: the finder under the box opens with it filled in. */
  employerName?: string;
  /** One more step this page offers, such as following the employer. */
  extra?: { href: string; label: string } | null;
  /** For the lookup event, so the funnel says which page sent the lookup. */
  source: string;
  /** "PERM" on PERM pages; "DOL" where the number may be a wage request or an LCA. */
  numberKind?: "PERM" | "DOL";
  /** The box's name for a screen reader, where a page holds two of them. */
  label?: string;
  className?: string;
}

export function PlainCaseNextStep({
  question,
  searchHref,
  searchLabel,
  employerName,
  extra = null,
  source,
  numberKind = "PERM",
  label = "Check your case",
  className,
}: PlainCaseNextStepProps) {
  return (
    <section aria-label={label} className={cn("object p-5 sm:p-6", className)}>
      <h2 className={`text-balance ${CARD_TITLE}`}>{question}</h2>{" "}
      <CasePromises className="mt-4" />{" "}
      <CaseLookupForm
        className="mt-4"
        compact
        label={`Your ${numberKind} case number`}
        searchHref={searchHref}
        searchLabel={searchLabel}
        employerName={employerName}
        source={source}
        more={extra ? [extra] : undefined}
        boxed
      />
    </section>
  );
}
