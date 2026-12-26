import Link from "next/link";
import { FolderOpenIcon, PencilSimpleIcon } from "@phosphor-icons/react/ssr";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The person's own case page, with every step's dates open to change (MyCaseDetails). */
export const editOwnCaseHref = (id: string): string => `/cases/${id}?edit=1`;

/**
 * The two things anyone does with a case, as buttons on every card that shows one: open it, or change its dates. The
 * case's name follows each for a screen reader, so a page of them never reads "Open, Open, Open".
 */
export function CaseActions({
  id,
  name,
  editHref = editOwnCaseHref(id),
  className,
}: {
  id: string;
  name: string;
  /** Where Edit goes: the person's own case page, unless the card is a case manager's (`/cases/<id>/edit`). */
  editHref?: string;
  className?: string;
}) {
  const cls = buttonVariants({ variant: "outline", size: "sm", className: "text-base" });
  return (
    <div className={cn("flex flex-wrap gap-3", className)}>
      <Link href={`/cases/${id}`} className={cls}>
        <FolderOpenIcon weight="bold" aria-hidden="true" />
        <span>
          Open<span className="sr-only">{` ${name}`}</span>
        </span>
      </Link>{" "}
      <Link href={editHref} className={cls}>
        <PencilSimpleIcon weight="bold" aria-hidden="true" />
        <span>
          Edit<span className="sr-only">{` ${name}`}</span>
        </span>
      </Link>
    </div>
  );
}
