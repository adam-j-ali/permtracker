import { PencilSimpleIcon, PlusIcon } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";

import { BoldPicture } from "@/components/ui/bold-picture";
import { keepWhole } from "@/components/ui/keep-whole";
import type { BoldPictureName } from "@/lib/boldPictures";

/** The box around a step's rows on a person's own case. */
export const GUIDE_ROWS = "mt-3 divide-y-2 divide-border border-2 border-foreground bg-card";

/** One subject of a step on a person's own case: its picture, its name and its days, the whole row opening its page. */
export function GuideRow({ picture, title, said, filled, isPrivate, onOpen }: { picture: BoldPictureName; title: string; said: ReactNode; filled: boolean; /** It says something only the person should see on a shared screen. */ isPrivate?: boolean; onOpen: () => void }) {
  const Icon = filled ? PencilSimpleIcon : PlusIcon;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left text-base transition-colors hover:bg-tint focus-visible:-outline-offset-4 motion-reduce:transition-none"
      >
        <BoldPicture name={picture} flat framed className="w-11 shrink-0 p-0.5 max-[359px]:hidden" />{" "}
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title}</span>{" "}
          <span className="block text-muted-foreground" data-private={isPrivate || undefined}>
            {keepWhole(said)}
          </span>
        </span>{" "}
        <Icon className="size-4 shrink-0 text-muted-foreground" weight="bold" aria-hidden="true" />
      </button>
    </li>
  );
}
