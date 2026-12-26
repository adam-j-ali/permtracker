"use client";

/**
 * The admin page's sections as tabs, so a growing page reads as a few short
 * ones. The chosen tab is the URL hash (#alerts) and nothing else, so a reload,
 * a shared link, an emailed link that came through sign-in, Back and Forward,
 * and a second link followed while the page is open all land on the section
 * they name. Arrow keys move between tabs, per the WAI-ARIA tabs pattern.
 *
 * A tab's `aliases` are the older addresses it answers, emailed links included (#reviews is a section of
 * To review): the tab opens and the element with that id is brought into view.
 */

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { useLeaveTab } from "@/components/cases/detail/UnsavedEdits";
import { choiceVariants } from "@/components/ui/choice";

export interface AdminTab {
  id: string;
  label: string;
  /** A count shown beside the label, when there is one worth seeing. */
  badge?: string | null;
  content: ReactNode;
  /** Older section names this tab answers. */
  aliases?: readonly string[];
}

const TAB_EVENT = "pt:admin-tab";

function subscribeHash(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  window.addEventListener(TAB_EVENT, onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(TAB_EVENT, onChange);
  };
}

const readHash = () => window.location.hash.slice(1);

/**
 * Brings the section an address names into view once it's on the page, and again when `ready` turns, since what
 * loads above it moves it.
 */
export function ScrollToSection({ ready }: { ready: boolean }) {
  const hash = useSyncExternalStore(subscribeHash, readHash, () => "");
  useEffect(() => {
    if (!hash) return;
    const el = document.getElementById(hash);
    if (el?.hasAttribute("data-admin-section")) el.scrollIntoView?.();
  }, [hash, ready]);
  return null;
}

export function AdminTabs({ tabs }: { tabs: AdminTab[] }) {
  // Read from the address on every render and every hash change: read once, a
  // link followed while the page was open, or an address that settled a moment
  // after the tabs mounted (a sign-in's navigation), left the old tab showing.
  // These tabs only mount in the browser, after the admin data loads.
  const fromHash = useSyncExternalStore(subscribeHash, readHash, () => "");
  const active = tabs.find((t) => t.id === fromHash || t.aliases?.includes(fromHash))?.id ?? tabs[0]?.id ?? "";
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  // A tab holding typed words asks before it closes.
  const leave = useLeaveTab();

  function choose(id: string, focus = false) {
    const go = () => {
      // replaceState fires no hashchange, so the store is told by hand.
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${id}`);
      window.dispatchEvent(new Event(TAB_EVENT));
      if (focus) refs.current[id]?.focus();
    };
    if (id === active) go();
    else leave(go);
  }

  function onKey(e: React.KeyboardEvent, i: number) {
    const n = tabs.length;
    const next = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    choose(tabs[next]!.id, true);
  }

  return (
    <div>
      <div role="tablist" aria-label="Admin sections" className="flex flex-wrap gap-2">
        {tabs.map((t, i) => {
          const selected = t.id === active;
          return (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[t.id] = el;
              }}
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={selected}
              aria-controls={`panel-${t.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => choose(t.id)}
              onKeyDown={(e) => onKey(e, i)}
              className={choiceVariants({ on: selected })}
            >
              {t.label}
              {/* On the lime pick the count takes the tab's own ink: grey there measured about 3:1. */}
              {t.badge ? <span className={`tabular-nums ${selected ? "text-current" : "text-muted-foreground"}`}> {t.badge}</span> : null}
            </button>
          );
        })}
      </div>
      {tabs.map((t) => (
        <div
          key={t.id}
          role="tabpanel"
          id={`panel-${t.id}`}
          aria-labelledby={`tab-${t.id}`}
          hidden={t.id !== active}
          className="pt-6"
        >
          {t.id === active ? t.content : null}
        </div>
      ))}
    </div>
  );
}
