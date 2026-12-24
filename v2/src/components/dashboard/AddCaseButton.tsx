import Link from "next/link";
import { PlusIcon } from "@phosphor-icons/react/ssr";

import { buttonVariants } from "@/components/ui/button";

/** The words on it, the same on every signed-in page. */
export const ADD_CASE = "Add a case";

/**
 * The one way to add a case, top right on every signed-in page that shows cases: the journey, the cases, the calendar,
 * the timeline and the case manager's dashboard. Its page holds every way in (cases/new): a number, only the dates, or
 * everything from a USCIS account; for someone managing cases, the case form.
 */
export default function AddCaseButton({ className, tour }: { className?: string; tour?: string }) {
  return (
    <Link href="/cases/new" className={buttonVariants({ size: "lg", className })} data-tour={tour}>
      <PlusIcon weight="bold" aria-hidden="true" />
      {ADD_CASE}
    </Link>
  );
}
