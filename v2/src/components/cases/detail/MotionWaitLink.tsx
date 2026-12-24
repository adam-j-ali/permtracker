import Link from "next/link";
import type { ReactNode } from "react";

import { KeepWhole } from "@/components/ui/keep-whole";

/** Where a denied case's note answers "how long does that take": our own page of the form a motion goes on. */
export function MotionWaitLink(): ReactNode {
  return (
    <Link href="/uscis-processing-times/i-290b" className="link">
      <KeepWhole>{"How long USCIS takes on an I-290B"}</KeepWhole>
    </Link>
  );
}
