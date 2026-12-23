import { PendingLink } from "@/components/ui/pending-link";
import { searchRows } from "@/lib/search/rowsHref";

/**
 * Under a section of reported medians: the cases themselves, each with its own dates or days, in the master search
 * filtered to this page. The words say who reported them, since nobody has checked one.
 */
export function ReportedRowsLink({ set, filters, children }: { set: "reported-cases" | "reported-steps" | "consulate-reports"; filters?: Readonly<Record<string, string>>; children: string }) {
  return (
    <p className="mt-3">
      <PendingLink href={searchRows(set, filters)} className="link inline-flex min-h-11 items-center text-base font-semibold">
        {children}
      </PendingLink>
    </p>
  );
}
