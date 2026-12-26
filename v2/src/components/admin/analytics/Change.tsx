import { ArrowDownIcon, ArrowUpIcon, MinusIcon } from "@phosphor-icons/react/ssr";

import { cn } from "@/lib/utils";
import type { Direction } from "./words";

/** A change said in an arrow, a colour and words. `upIsBad` for the figures where going up is worse. */
export function Change({ words, direction, upIsBad = false, className }: { words: string; direction: Direction; upIsBad?: boolean; className?: string }) {
  const good = direction === (upIsBad ? "down" : "up");
  const Icon = direction === "up" ? ArrowUpIcon : direction === "down" ? ArrowDownIcon : MinusIcon;
  const tone = direction === "up" || direction === "down" ? (good ? "text-data-good-ink" : "text-data-bad-ink") : "text-muted-foreground";
  return (
    <span className={cn("flex items-start gap-1.5", tone, className)}>
      <Icon className="mt-1 size-4 shrink-0" weight="bold" aria-hidden="true" />{" "}
      <span>{words}</span>
    </span>
  );
}
