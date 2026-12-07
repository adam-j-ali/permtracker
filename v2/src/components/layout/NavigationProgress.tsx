"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

/**
 * A thin lime bar along the top of the window while a page is on its way, for every way of leaving a page: a link
 * anywhere (the header, the menu, the data rail, a link inside a page), a search form sent by GET, or the browser's
 * back and forward.
 *
 * WHY ONE BAR AND NOT A MARKER ON EACH LINK. PendingLink and NavLink mark the links that use them, but a tap on any
 * other link left the old page standing with nothing to say the tap had landed until the next page drew (the owner,
 * Dec 7 2026: "not just waiting", on the menu's links to USCIS decisions by day). The bar answers every navigation in
 * one place, and the per-link markers stay where they are.
 *
 * IT NEVER FLASHES. It appears only after PROGRESS_DELAY_MS, the same wait as the link markers, so a prefetched or
 * cached page, which arrives first, never shows it. It ends the moment the new address commits, and gives up after
 * PROGRESS_GIVE_UP_MS so a navigation that dies never leaves it standing. Under reduced motion it holds still.
 *
 * It listens in the capture phase because Next's <Link> cancels the click's default and navigates itself: a bubbling
 * listener would see every link click as cancelled. A screen reader hears "Loading the page" only when the wait passes
 * a second, so ordinary clicks stay silent.
 */
export const PROGRESS_DELAY_MS = 150;
export const PROGRESS_GIVE_UP_MS = 15_000;
const ANNOUNCE_AFTER_MS = 1_000;

/** Where a click or form would take the reader, or null when it wouldn't load another page here. */
function leadsElsewhere(href: string | null | undefined): boolean {
  if (!href) return false;
  let to: URL;
  try {
    to = new URL(href, window.location.href);
  } catch {
    return false;
  }
  if (to.origin !== window.location.origin) return false;
  if (!/^https?:$/.test(to.protocol)) return false;
  // The same page, or only a heading on it: nothing to wait for.
  return to.pathname !== window.location.pathname || to.search !== window.location.search;
}

function linkIn(target: EventTarget | null): HTMLAnchorElement | null {
  return target instanceof Element ? target.closest("a[href]") : null;
}

function Bar() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [on, setOn] = useState(false);
  const [announce, setAnnounce] = useState(false);
  const timers = useRef<number[]>([]);

  const clear = () => {
    for (const t of timers.current) window.clearTimeout(t);
    timers.current = [];
  };

  // A new address has committed: the page is here.
  useEffect(() => {
    clear();
    setOn(false);
    setAnnounce(false);
  }, [pathname, search]);

  useEffect(() => {
    const start = () => {
      clear();
      timers.current.push(
        window.setTimeout(() => setOn(true), PROGRESS_DELAY_MS),
        window.setTimeout(() => setAnnounce(true), ANNOUNCE_AFTER_MS),
        window.setTimeout(() => {
          setOn(false);
          setAnnounce(false);
        }, PROGRESS_GIVE_UP_MS),
      );
    };
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = linkIn(e.target);
      if (!a || a.hasAttribute("download") || a.dataset.noProgress !== undefined) return;
      if (a.target && a.target !== "_self") return;
      if (leadsElsewhere(a.getAttribute("href"))) start();
    };
    const onSubmit = (e: SubmitEvent | Event) => {
      const form = e.target instanceof HTMLFormElement ? e.target : null;
      if (!form || (form.method || "get").toLowerCase() !== "get" || form.target === "_blank") return;
      const action = form.getAttribute("action") || window.location.pathname;
      if (new URL(action, window.location.href).origin === window.location.origin) start();
    };
    const onPop = () => start();
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener("popstate", onPop);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("popstate", onPop);
      clear();
    };
  }, []);

  return (
    <>
      <div
        aria-hidden="true"
        data-nav-progress=""
        data-on={on || undefined}
        className="nav-progress pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px] opacity-0 data-[on]:opacity-100"
      />
      <span role="status" className="sr-only">
        {on && announce ? "Loading the page" : ""}
      </span>
    </>
  );
}

export function NavigationProgress() {
  // useSearchParams needs its own boundary, or a prerendered page fails its build.
  return (
    <Suspense fallback={null}>
      <Bar />
    </Suspense>
  );
}
