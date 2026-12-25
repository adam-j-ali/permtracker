import { FindBox } from "@/components/search/FindBox";
import { FIND_EXAMPLES } from "@/lib/search/findExamples";
import { cn } from "@/lib/utils";
import { CARD_TITLE } from "@/lib/pageTitle";

/**
 * The closing box on the pages past PERM (the I-140, the I-485, after the green card, the USCIS pages): a USCIS
 * receipt, where the PERM box would ask for a case number those readers no longer have (Nov 26 2026).
 */
export function ReceiptNextStep({ className }: { className?: string }) {
  return (
    <section aria-label="Check a USCIS receipt" className={cn("object p-5 sm:p-6", className)}>
      <h2 className={`text-balance ${CARD_TITLE}`}>Waiting on a case?</h2>{" "}
      <p className="mt-2 text-base leading-relaxed">
        Type a USCIS receipt, a DOL case number or an employer to see where it stands, how the cases near it are moving,
        and get an email when it changes.
      </p>{" "}
      <FindBox className="mt-4" examples={FIND_EXAMPLES} source="receipt-next-step" />
    </section>
  );
}
