import { IntentLink } from "@/components/ui/intent-link";

import { SiteImage } from "@/components/ui/site-image";
import { keepWhole } from "@/components/ui/keep-whole";
import type { AppRow } from "@/lib/compare/categories";
import { cn } from "@/lib/utils";

/** The apps to look at first, each under the need it answers, with the first screen of its own site. */
export function AppPicks({ rows, picks, ownHref }: { rows: readonly AppRow[]; picks: readonly { slug: string; need: string; why: string }[]; /** Where this site's own card goes. */ ownHref: string }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4 [&>*]:min-w-0">
      {picks.map((p, i) => {
        const r = rows.find((x) => x.slug === p.slug);
        if (!r) return null;
        const ours = i === 0;
        return (
          <li key={p.slug} className={cn("object group relative flex flex-col bg-card", ours && "object-mine")}>
            <p className="flex min-h-14 items-center border-b-2 border-foreground bg-tint px-3 py-2 text-sm font-semibold leading-snug sm:px-4">{keepWhole(p.need)}</p>{" "}
            {r.shot ? (
              <SiteImage src={r.shot.src} width={960} height={540} alt={r.shot.alt} sizes="(min-width: 1024px) 280px, 50vw" loading="eager" className="block aspect-video h-auto w-full border-b-2 border-foreground object-cover object-left-top" />
            ) : null}{" "}
            <div className="flex grow flex-col gap-1 p-3 sm:p-4">
              <IntentLink href={ours ? ownHref : `/compare/${r.slug}`} prefetch={false} className="font-heading text-lg font-bold leading-tight underline decoration-2 underline-offset-4 after:absolute after:inset-0 group-hover:decoration-4 sm:text-xl">
                {r.name}
              </IntentLink>{" "}
              <p className="text-sm leading-snug sm:text-base">{keepWhole(p.why)}</p>{" "}
              <p className="mt-auto pt-2 text-sm font-semibold text-soft">{r.price}{" "}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
