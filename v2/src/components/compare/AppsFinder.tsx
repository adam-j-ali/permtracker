"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  AndroidLogoIcon,
  AppleLogoIcon,
  BellRingingIcon,
  BrowserIcon,
  CheckIcon,
  EnvelopeSimpleIcon,
  GiftIcon,
  IdentificationCardIcon,
  MegaphoneIcon,
  ProhibitIcon,
  TranslateIcon,
  UserIcon,
  type Icon,
} from "@phosphor-icons/react";

import { BoldPicture } from "@/components/ui/bold-picture";
import { Button } from "@/components/ui/button";
import { choiceVariants } from "@/components/ui/choice";
import { keepWhole } from "@/components/ui/keep-whole";
import { SiteImage } from "@/components/ui/site-image";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { FILTERS, keptBy, type AppRow, type FilterKey } from "@/lib/compare/appFilters";
import { cn } from "@/lib/utils";

/** Each pick's picture on its own tint, light then dark. `not` draws a small "no" over it. */
const FACE: Record<FilterKey, { icon: Icon; ground: string; not?: boolean }> = {
  iphone: { icon: AppleLogoIcon, ground: "bg-[#DDEBFF] dark:bg-[#1B2A40]" },
  android: { icon: AndroidLogoIcon, ground: "bg-[#DDF2E8] dark:bg-[#17322A]" },
  browser: { icon: BrowserIcon, ground: "bg-[#D9E6FF] dark:bg-[#1A2744]" },
  phonealerts: { icon: BellRingingIcon, ground: "bg-[#FFF3CC] dark:bg-[#38321A]" },
  emailalerts: { icon: EnvelopeSimpleIcon, ground: "bg-[#FCEBCB] dark:bg-[#3A2E17]" },
  free: { icon: GiftIcon, ground: "bg-[#DDF2E8] dark:bg-[#17322A]" },
  noaccount: { icon: UserIcon, ground: "bg-[#DDEBFF] dark:bg-[#1B2A40]", not: true },
  noads: { icon: MegaphoneIcon, ground: "bg-[#FCEBCB] dark:bg-[#3A2E17]", not: true },
  spanish: { icon: TranslateIcon, ground: "bg-[#FFF3CC] dark:bg-[#38321A]" },
  account: { icon: IdentificationCardIcon, ground: "bg-[#D9E6FF] dark:bg-[#1A2744]" },
};

function Face({ k, small = false, className }: { k: FilterKey; /** Beside a word: too small for two marks, so a "no" is the mark by itself. */ small?: boolean; className?: string }) {
  const { icon: Glyph, not } = FACE[k];
  if (small && not) return <ProhibitIcon weight="bold" aria-hidden="true" className={cn("shrink-0", className)} />;
  return (
    <span aria-hidden="true" className={cn("relative inline-flex shrink-0", className)}>
      <Glyph weight="fill" className="size-full" />
      {not ? <ProhibitIcon weight="bold" className="absolute -bottom-1 -right-1.5 size-[70%] bg-card text-destructive" /> : null}
    </span>
  );
}

const PER_PAGE = 6;

/**
 * What each app does, as a wall of tiles: every tile counts the apps that do it, and pressing one keeps only those.
 * Under it the apps themselves, six at a time, each with a picture of its own site. The picks live in the address.
 */
export function AppsFinder({ rows, ownSlug, ownHref }: { rows: readonly AppRow[]; ownSlug: string; ownHref: string }) {
  const params = useUrlSearchParams();
  const on: FilterKey[] = FILTERS.map((f) => f.key).filter((k) => params.get(k) === "1");
  const kept = keptBy(rows, on);
  const key = on.join();
  // The page belongs to the picks it was turned under: a new pick starts at the first page again.
  const [turned, setTurned] = useState({ key, page: 0 });
  const page = turned.key === key ? turned.page : 0;
  const top = useRef<HTMLDivElement>(null);
  const pages = Math.max(1, Math.ceil(kept.length / PER_PAGE));
  const shown = kept.slice(page * PER_PAGE, (page + 1) * PER_PAGE);
  const turn = (to: number) => {
    setTurned({ key, page: to });
    if ((top.current?.getBoundingClientRect().top ?? 0) < 0) top.current?.scrollIntoView({ block: "start" });
  };
  return (
    <div>
      {/* On a phone the tiles fill the screen, so what a tap found is said above them, with the way down to it. */}
      <p role="status" className="flex min-h-11 flex-wrap items-center gap-x-4 text-base">
        {on.length ? (
          <>
            <span className="font-semibold">
              {kept.length} of {rows.length} do {on.length === 1 ? "that" : "all of that"}
            </span>{" "}
            {kept.length ? (
              <a href="#apps-found" className="link inline-flex min-h-11 items-center">
                See {kept.length === 1 ? "it" : "them"}
              </a>
            ) : null}
          </>
        ) : (
          <span className="text-soft">Tap a tile to keep the apps that do it. The number is how many.</span>
        )}
      </p>{" "}
      <div role="group" aria-label="Keep the apps that have" className="mt-2 grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-5 [&>*]:min-w-0">
        {FILTERS.map((f) => {
          const picked = on.includes(f.key);
          const n = keptBy(rows, picked ? on : [...on, f.key]).length;
          return (
            <button
              key={f.key}
              type="button"
              aria-pressed={picked}
              onClick={() => patchAddress({ [f.key]: picked ? null : "1" })}
              className={cn(choiceVariants({ on: picked }), "h-auto flex-col items-stretch justify-start gap-0 p-0 text-left")}
            >
              <span className="flex items-stretch border-b-2 border-foreground">
                <span className={cn("flex w-14 items-center justify-center border-r-2 border-foreground py-2.5 text-foreground", FACE[f.key].ground)}>
                  <Face k={f.key} className="size-7" />
                </span>
                <span className="flex grow items-center justify-between gap-2 px-3">
                  <span className="font-heading text-2xl font-bold tabular-nums">{n}{" "}</span>
                  {picked ? <CheckIcon weight="bold" aria-hidden="true" className="size-5" /> : null}
                </span>
              </span>{" "}
              <span className="flex grow items-center px-3 py-2 text-base font-semibold leading-snug">{keepWhole(f.label)}{" "}</span>
              <span aria-hidden="true" className="block h-2 w-full bg-foreground/10">
                <span className={cn("block h-full", picked ? "bg-foreground" : "bg-chart-blue")} style={{ width: `${(n / rows.length) * 100}%` }} />
              </span>
            </button>
          );
        })}
      </div>{" "}
      <div ref={top} id="apps-found" className="mt-6 flex scroll-mt-20 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 className="text-base font-semibold">{on.length ? `${kept.length} of ${rows.length}` : `All ${rows.length}, this site included`}</h3>{" "}
        {on.length ? (
          <button type="button" onClick={() => patchAddress(Object.fromEntries(on.map((k) => [k, null])))} className="link inline-flex min-h-11 items-center text-base">
            Show all {rows.length}
          </button>
        ) : null}
      </div>{" "}
      {shown.length ? (
        <ul className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 [&>*]:min-w-0">
          {shown.map((r) => (
            <AppCard key={r.slug} row={r} href={r.slug === ownSlug ? ownHref : `/compare/${r.slug}`} ours={r.slug === ownSlug} />
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-base">None of them does all of those. Take one pick off.</p>
      )}{" "}
      {pages > 1 ? (
        <nav aria-label="Pages of apps" className="mt-6 flex items-center justify-between gap-4 sm:justify-center sm:gap-6">
          <Button variant="outline" disabled={page === 0} onClick={() => turn(page - 1)}>
            Previous
          </Button>{" "}
          <span className="text-base tabular-nums">
            Page {page + 1} of {pages}
          </span>{" "}
          <Button variant="outline" disabled={page === pages - 1} onClick={() => turn(page + 1)}>
            Next
          </Button>
        </nav>
      ) : null}
    </div>
  );
}

/** One app: its own site's first screen, who it suits, what it costs, and the picks it has. */
function AppCard({ row: r, href, ours }: { row: AppRow; href: string; ours: boolean }) {
  const has = FILTERS.filter((f) => r[f.field] && f.key !== "free");
  return (
    <li className={cn("object group relative flex flex-col bg-card", ours && "object-mine")}>
      <div className="grid grid-cols-[7rem_minmax(0,1fr)] sm:block">
        <div className="border-r-2 border-foreground sm:border-b-2 sm:border-r-0">
          {r.shot ? (
            <SiteImage src={r.shot.src} width={960} height={540} alt="" sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 112px" className="block h-full w-full bg-tint object-cover object-left-top sm:aspect-[2/1] sm:h-auto" />
          ) : (
            <BoldPicture name="phone" className="flex h-full items-center p-2 sm:aspect-[2/1] sm:h-auto sm:justify-center [&_img]:sm:h-full [&_img]:sm:w-auto" />
          )}
        </div>{" "}
        <div className="p-3 sm:p-4 sm:pb-3">
          <h4 className="font-heading text-lg font-bold leading-tight sm:text-xl">
            <Link href={href} prefetch={false} className="underline decoration-2 underline-offset-4 after:absolute after:inset-0 group-hover:decoration-4">
              {r.name}
            </Link>
          </h4>{" "}
          <p className="mt-1.5 text-base leading-snug">{keepWhole(r.bestFor)}</p>{" "}
          <p className="mt-2 text-sm font-semibold text-soft">{r.price}</p>
        </div>
      </div>{" "}
      <ul aria-label={`What ${r.name} has`} className="mt-auto flex flex-wrap gap-x-4 gap-y-1.5 border-t-2 border-foreground bg-tint px-3 py-2.5 text-sm font-semibold sm:px-4">
        {has.map((f) => (
          <li key={f.key} className="inline-flex items-center gap-1.5">
            <Face k={f.key} small className="size-4" />
            {keepWhole(f.label)}{" "}
          </li>
        ))}
      </ul>
    </li>
  );
}
