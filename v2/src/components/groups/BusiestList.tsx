import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";

/** The busiest groups of a kind, as named bars. */
export function BusiestList({ label, path, query = "", items }: { label: string; path: string; /** The reader's pick, carried to each group's own page ("?fy=2024"). */ query?: string; items: { slug: string; label: string; total: number; tip: string }[] }) {
  const max = Math.max(1, ...items.map((r) => r.total));
  return (
    <ChartTips label={label} className="mt-5">
      <ol className="space-y-2.5">
        {items.map((r) => (
          <Fragment key={r.slug}>
            {" "}
            <li
              data-tip={r.tip}
              // On a phone the name sits above its bar; side by side, a long name took the whole row and the bar vanished.
              className="grid grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,20rem)_minmax(0,1fr)_5rem] lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)_5rem] [&>*]:min-w-0"
            >
              {/* 44px to tap on a phone, where the name sits alone on its line. */}
              <IntentLink href={`${path}/${r.slug}${query}`} className="link col-span-2 block break-words py-3 text-sm leading-5 sm:col-span-1 sm:py-0">
                {keepWhole(r.label)}
              </IntentLink>{" "}
              <span aria-hidden="true" className="block h-5">
                <span className="block h-full border-input bg-primary border" style={{ width: `${Math.max(3, (r.total / max) * 100)}%` }} />
              </span>{" "}
              <span className="text-right text-sm font-bold tabular-nums">{formatInt(r.total)}</span>
            </li>
          </Fragment>
        ))}
      </ol>
    </ChartTips>
  );
}
