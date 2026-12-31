import type { ComponentProps } from "react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

/** What a calculator's worked example is about, its tag first, so nobody skimming takes the example's verdict for their own. */
export function ExampleLine({ children, className, ...props }: Omit<ComponentProps<"p">, "children"> & { children: string }) {
  return (
    <p className={cn("text-base leading-relaxed text-soft", className)} {...props}>
      <b className="mr-1 inline-block border-2 border-foreground bg-card px-2 font-bold text-foreground">For example</b> <KeepWhole>{children}</KeepWhole>
    </p>
  );
}
