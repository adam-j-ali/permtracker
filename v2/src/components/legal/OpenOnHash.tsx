"use client";

import { useEffect } from "react";

/**
 * Opens the folded section a link points at: the fold around the target, or the one a part marks with
 * `data-anchored`, so a link to the part's heading opens what's under it.
 *
 * The legal pages fold each section under its heading. A jump
 * from the section index lands on the heading either way, since the summary is
 * always shown; this opens the section too, on load and on every hash change,
 * so following "#user-accounts" shows the clause and not just its title.
 * Find-in-page already opens a closed `<details>` in current browsers.
 */
export function OpenOnHash() {
  useEffect(() => {
    const show = (hash: string) => {
      const id = decodeURIComponent(hash.slice(1));
      const target = id ? document.getElementById(id) : null;
      const fold = target?.closest("details") ?? target?.querySelector("details[data-anchored]");
      if (!target || !fold) return;
      // A fold can sit inside a folded list, so each one around it opens too.
      let opened = false;
      for (let f: Element | null | undefined = fold; f; f = f.parentElement?.closest("details")) {
        if (f.hasAttribute("open")) continue;
        f.setAttribute("open", "");
        opened = true;
      }
      if (!opened) return;
      // The browser jumped while the fold was shut, so the jump is made again.
      target.scrollIntoView?.();
    };
    const open = () => show(window.location.hash);
    // The app's own links change the address with no hashchange, so a click on one is read as it happens.
    const clicked = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href*='#']") : null;
      if (link && link.origin === window.location.origin && link.pathname === window.location.pathname) show(link.hash);
    };
    open();
    window.addEventListener("hashchange", open);
    document.addEventListener("click", clicked);
    return () => {
      window.removeEventListener("hashchange", open);
      document.removeEventListener("click", clicked);
    };
  }, []);
  return null;
}
