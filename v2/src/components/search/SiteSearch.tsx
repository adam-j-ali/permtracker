"use client";

/**
 * The header's one box: it takes whatever a person has (a DOL case number, a USCIS receipt, an employer or law firm, a
 * month or a day, or any words), and the Cmd+K / Ctrl+K shortcut.
 *
 * A REAL FORM. Without scripts it submits to `/find?q=`, the same answer as the homepage's box (src/app/find/route.ts):
 * a case number's or a receipt's record, an employer's or a law firm's page, or the search of every case. With scripts, focusing or typing in it opens the search palette with what's been
 * typed, and the palette reads it (src/lib/universalQuery.ts): a number or a receipt straight to its record, a month
 * or a day to its filings, a name to its matches, other words to the search of every case.
 *
 * ONE COMPONENT, BOTH TRIGGERS: the box from 1280px, a search button below it. Two components would mean two Cmd+K
 * listeners and two palettes opening at once. The palette is loaded on first open, so the public pages ship a box
 * and a key listener and nothing else.
 */

import * as React from "react";
import dynamic from "next/dynamic";
import { CircleNotchIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";

import { cn } from "@/lib/utils";
import { trackPaletteOpened } from "@/lib/funnelEvents";
import { FIND_PATH } from "@/lib/search/address";
import { NUMBERS_TEXT_MAX } from "@/lib/search/numbers";

const SearchPalette = dynamic(() => import("./SearchPalette"), { ssr: false });

/**
 * What the box asks for, everywhere it appears: 210px of Inter at 16px, inside the 220px a phone's box has
 * (scripts/audit_placeholders.py). The palette's line under its box names every kind it takes.
 */
export const SEARCH_PLACEHOLDER = "Case number, name or date";

export function SiteSearch({ className }: { className?: string }) {
  const [open, setOpen] = React.useState(false);
  const [initialQuery, setInitialQuery] = React.useState("");
  // The palette mounts after the first open and stays mounted after it.
  const [everOpened, setEverOpened] = React.useState(false);
  const [ready, setReady] = React.useState(false);
  const onReady = React.useCallback(() => setReady(true), []);
  const loadingPalette = everOpened && !ready;

  const openPalette = React.useCallback((how: "shortcut" | "button", typed = "") => {
    setInitialQuery(typed);
    setEverOpened(true);
    setOpen(true);
    trackPaletteOpened(how);
  }, []);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setEverOpened(true);
        setOpen((v) => {
          if (!v) trackPaletteOpened("shortcut");
          return !v;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const Icon = loadingPalette ? CircleNotchIcon : MagnifyingGlassIcon;
  const icon = (
    <Icon
      aria-hidden="true"
      className={cn("size-5 shrink-0 text-muted-foreground", loadingPalette && "animate-spin motion-reduce:animate-none")}
    />
  );

  return (
    <>
      <button
        type="button"
        onClick={() => openPalette("button")}
        aria-label={loadingPalette ? "Opening search" : "Search"}
        aria-busy={loadingPalette}
        className="flex size-11 items-center justify-center text-foreground hover:bg-accent xl:hidden"
      >
        {icon}
      </button>{" "}
      <form
        action={FIND_PATH}
        method="get"
        role="search"
        className={cn("relative hidden items-center xl:flex", className)}
        onSubmit={(e) => {
          // With scripts, the palette answers instead of a page load.
          e.preventDefault();
          const typed = new FormData(e.currentTarget).get("q");
          openPalette("button", typeof typed === "string" ? typed : "");
        }}
      >
        <label htmlFor="site-search" className="sr-only">
          Search
        </label>
        <span className="pointer-events-none absolute left-3">{icon}</span>
        <input
          maxLength={NUMBERS_TEXT_MAX}
          id="site-search"
          name="q"
          type="search"
          autoComplete="off"
          enterKeyHint="search"
          placeholder={SEARCH_PLACEHOLDER}
          onFocus={(e) => openPalette("button", e.currentTarget.value)}
          // The palette loads on first open: what's typed here meanwhile goes into its box.
          onChange={(e) => setInitialQuery(e.currentTarget.value)}
          className="h-10 w-full min-w-0 text-ellipsis border border-input bg-card pl-10 pr-3 text-base placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring min-[1440px]:pr-12"
        />
        <kbd className="pointer-events-none absolute right-3 hidden font-mono text-sm text-muted-foreground min-[1440px]:inline">
          ⌘K
        </kbd>
      </form>
      {everOpened ? (
        <SearchPalette
          open={open}
          onOpenChange={setOpen}
          onReady={onReady}
          initialQuery={initialQuery}
        />
      ) : null}
    </>
  );
}
