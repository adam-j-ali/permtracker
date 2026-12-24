/**
 * The public page a reader pressed "Sign in" on, so sign-in can bring them back to it.
 *
 * KEPT IN THIS PAGE'S MEMORY ONLY, from the press to the sign-in page: moving between them is a page change inside
 * the same document, so nothing is written to the browser's storage. A sign-in page opened in a new tab, or loaded
 * afresh, knows nothing and ends on the dashboard, as before.
 *
 * Only a plain `/login` link is noted (`noteSignInPress`). One that already says where it leads (a return page, the
 * calculator's dates, a lookup's number) is left alone, and so is a press on the homepage, which nobody means to go
 * back to, or on a page whose address holds a receipt number or a key: a return address goes to the server and into
 * browser history in `?next=`. The page itself passes `safeReturnPath`, the rule every return address does.
 */
import { CARRIED_PARAM, ROAD_PARAM } from "@/lib/carriedCase";
import { currentPage, loginHrefFor, RETURN_PARAM, safeReturnPath } from "@/lib/auth/returnTo";

let from: string | null = null;

const PRIVATE_PARAMS = new Set(["receipt", "t", "token", "key"]);
/** A USCIS receipt number, once a value's spaces, dashes and stars are out. */
const RECEIPT = /[A-Z]{3}\d{9}/i;

/** Whether a page's search holds a receipt number, or a key that opens something for whoever has it. */
function holdsPrivate(search: string): boolean {
  return [...new URLSearchParams(search)].some(([name, value]) => PRIVATE_PARAMS.has(name.toLowerCase()) || RECEIPT.test(value.replace(/[^A-Za-z0-9]/g, "")));
}

/** A press on a link: notes the page when the link is a plain sign-in one opening in this tab. */
export function noteSignInPress(event: MouseEvent): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!link || link.getAttribute("href") !== "/login") return;
  from = window.location.pathname === "/" || holdsPrivate(window.location.search) ? null : safeReturnPath(currentPage());
}

/** Whether a sign-in address already says where it leads. */
function hasDestination(search: string): boolean {
  const params = new URLSearchParams(search);
  return [RETURN_PARAM, "redirect", CARRIED_PARAM, ROAD_PARAM].some((k) => params.has(k));
}

/**
 * On the sign-in page: its address with the noted page as the one to come back to, or null when there's nothing to
 * add. Read once: the note is gone after.
 */
export function loginHrefWithReturn(search: string): string | null {
  const page = from;
  from = null;
  if (!page || hasDestination(search)) return null;
  return loginHrefFor(page, Object.fromEntries(new URLSearchParams(search)));
}
