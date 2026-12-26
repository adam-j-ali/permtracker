import type { ReactNode } from "react";

import { BoldPicture } from "@/components/ui/bold-picture";
import { formatMonth } from "@/lib/dolFormat";
import { BAND_TITLE } from "@/lib/pageTitle";

/** Beside the sign-in form: the filing month DOL is deciding now, stamped. Without a month it's the welcome alone. */
export function SigninPicture({ month }: { month: string | null }): ReactNode {
  return (
    <div>
      <h2 className={BAND_TITLE}>Welcome back</h2>{" "}
      <div className="mt-8 border-2 border-foreground bg-card shadow-hard">
        <BoldPicture name="stamp" eager className="px-[18%] py-8" />{" "}
        {month ? (
          <p className="border-t-2 border-foreground bg-primary px-6 py-5 text-primary-foreground">
            <span className="block text-base font-semibold">DOL is now deciding cases filed in</span>{" "}
            <span className="mt-1 block font-heading text-3xl font-bold leading-none sm:text-4xl">{formatMonth(month)}</span>
          </p>
        ) : null}
      </div>
    </div>
  );
}
