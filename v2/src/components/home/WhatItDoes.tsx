import { CaretDownIcon } from "@phosphor-icons/react/ssr";

import { keepWhole } from "@/components/ui/keep-whole";

/**
 * One side's "What it does", folded under its film: the list and the full description (`ABOUT_TWO_HALVES`), in the
 * HTML for search and for answer engines, shut until asked.
 */
/** The list itself: what the site does, a line each, and the sentence that sums it up. */
export function DoesList({ items, lede, foldLede = false }: { items: readonly string[]; lede: string; /** The summing sentence behind its own fold, where the list already says enough. */ foldLede?: boolean }) {
  return (
    <>
      <ul className="flex flex-col gap-2.5">
        {items.map((item) => (
          <li key={item} className="flex gap-3 text-base leading-relaxed text-soft">
            <span aria-hidden="true" className="mt-[0.6em] block size-2 shrink-0 bg-primary" />
            <span>{item}{" "}</span>
          </li>
        ))}
      </ul>
      {foldLede ? (
        <details className="group mt-4 border-y-2 border-border">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between font-semibold [&::-webkit-details-marker]:hidden">
            Everything, in full{" "}
            <CaretDownIcon className="size-4 group-open:rotate-180 transition-transform duration-200 motion-reduce:transition-none" aria-hidden="true" />
          </summary>{" "}
          <p className="pb-4 text-base leading-relaxed text-soft">{keepWhole(lede)}</p>
        </details>
      ) : (
        <p className="mt-4 text-base leading-relaxed text-soft">{keepWhole(lede)}</p>
      )}
    </>
  );
}

export function WhatItDoes({ items, lede }: { items: readonly string[]; lede: string }) {
  return (
    <details className="group mt-4 border-y-2 border-border">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between font-semibold [&::-webkit-details-marker]:hidden">
        What it does{" "}
        <CaretDownIcon className="size-4 group-open:rotate-180 transition-transform duration-200 motion-reduce:transition-none" aria-hidden="true" />
      </summary>{" "}
      <div className="pb-4">
        <DoesList items={items} lede={lede} />
      </div>
    </details>
  );
}
