import type { ReactNode } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { Button } from "@/components/ui/button";

/** A calculator's next step: the one tool that uses the figure just worked out. Lime, under the answer. */
export function NextTool({ href, onClick, children }: { href: string; onClick?: () => void; children: ReactNode }) {
  return (
    <div data-next-step data-embed-hide className="mt-5 print:hidden">
      <Button asChild className="h-auto min-h-11 w-full whitespace-normal py-2 text-center sm:w-auto">
        <IntentLink href={href} onClick={onClick}>
          {children} <ArrowRightIcon aria-hidden="true" />
        </IntentLink>
      </Button>
    </div>
  );
}
