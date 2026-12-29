import Link from "next/link";

import { KeepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

/**
 * Said wherever filing the N-400 is discussed: the edition USCIS takes, and the day older editions stop being taken
 * (uscis.gov/n-400 and USCIS's alert of December 17, 2026), then what the new form asks.
 */
export function N400EditionNote({ className }: { className?: string }) {
  return (
    <p className={cn("text-base leading-relaxed text-muted-foreground", className)}>
      <KeepWhole>{"From January 19, 2027, USCIS takes only the N-400 edition dated 01/30/26, so check yours on "}</KeepWhole>
      <a href="https://www.uscis.gov/n-400" target="_blank" rel="noopener noreferrer" className="link">
        <KeepWhole>{"USCIS's N-400 page"}</KeepWhole>
      </a>
      {". "}
      <Link href="/guides/new-n-400-form" className="link">
        What the new form asks, and what to gather
      </Link>
      .
    </p>
  );
}
