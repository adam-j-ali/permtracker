import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * The sentence under a switch's name, which flips the switch as the name does. The name is a `Label` with the id
 * `switchLabelId(id)`, and the switch takes `switchNaming(id)`: it's called by its name alone and described by the
 * sentence, though both are its labels.
 */
export const switchLabelId = (id: string): string => `${id}-label`;
const switchNoteId = (id: string): string => `${id}-about`;
export const switchNaming = (id: string) => ({ "aria-labelledby": switchLabelId(id), "aria-describedby": switchNoteId(id) });

export function SwitchNote({ id, className, children }: { /** The switch's id. */ id: string; className?: string; children: ReactNode }) {
  return (
    <label htmlFor={id} id={switchNoteId(id)} className={cn("block cursor-pointer text-sm text-muted-foreground", className)}>
      {children}
    </label>
  );
}
