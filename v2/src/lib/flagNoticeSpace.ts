/**
 * Room for DOL's notice on FLAG before it's read. The banner can't be in a kept page's HTML (it would outlive the
 * notice), so the browser asks for it after the page has drawn, and it used to push every page down 46 to 66 px as the
 * reader began. The browser remembers how tall the banner stood last time; the root layout's <head> sets that height
 * before anything paints, and the empty place holds it until the banner arrives. A first visit has nothing to go by.
 */
const KEY = "pt:notice-height";
const HEIGHT_VAR = "--notice-h";

/** The class the banner's place wears: as tall as the last banner while it's empty. */
export const NOTICE_PLACE = "empty:min-h-[var(--notice-h,0px)]";

/** Plain ES5, and silent where storage is blocked. */
export const NOTICE_SPACE_BOOT =
  `(function(){try{var h=Number(window.localStorage.getItem(${JSON.stringify(KEY)}));` +
  `if(h>0&&h<200)document.documentElement.style.setProperty(${JSON.stringify(HEIGHT_VAR)},h+"px")}catch(e){}})()`;

/** The banner stands this tall now, or 0 when no notice is up: the place closes, here and on the next page. */
export function rememberNoticeHeight(px: number): void {
  if (px === 0) document.documentElement.style.removeProperty(HEIGHT_VAR);
  try {
    if (px > 0) window.localStorage.setItem(KEY, String(px));
    else window.localStorage.removeItem(KEY);
  } catch {
    // Storage is blocked: the next page finds out as a first visit does.
  }
}
