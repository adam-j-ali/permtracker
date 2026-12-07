/**
 * Navigations a page starts in code (a pick in the search palette, a receipt block typed in, a row opened from a list)
 * fire no link click or form submit, so the bar along the top (NavigationProgress.tsx) can't see them. They go through
 * pushWithProgress, which tells the bar first; `navigation-progress-push.test.ts` fails on a bare router.push.
 */
export const NAV_START_EVENT = "pt:navigate";

export function signalNavigation(href: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<string>(NAV_START_EVENT, { detail: href }));
}

type Pusher<O> = { push: (href: string, options?: O) => void };

export function pushWithProgress<O>(router: Pusher<O>, href: string, options?: O): void {
  signalNavigation(href);
  if (options === undefined) router.push(href);
  else router.push(href, options);
}
