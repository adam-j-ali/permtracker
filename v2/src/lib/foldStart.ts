/**
 * How a fold (components/ui/phone-fold.tsx) stands when its page opens, as one rule run twice: while the HTML is still
 * arriving (FOLD_BOOT, in the root layout's <head>) and by the component for a page React builds in the browser. A fold
 * shut only once React was up took its height out from under a reader who had followed a link into the page, gone back
 * to it, or scrolled: the page jumped.
 *
 * The boot script also opens any closed fold holding the address's target before the browser jumps there: opened after
 * the jump, it pushed everything under it down the screen. A fold that a link opens by name (`data-linked`, the share
 * form's `#share`) opens the same way.
 *
 * `foldAtStart` reads everything from the element and the address and is written out as text, so it names nothing
 * outside itself. It answers whether this width folds the group at all; `keep` leaves it as it stands.
 */
export function foldAtStart(fold: HTMLDetailsElement, keep: boolean): boolean {
  const wide = window.matchMedia(fold.getAttribute("data-wide") as string).matches;
  const shutOn = fold.getAttribute("data-shut");
  const shuts = shutOn === "both" || (shutOn === "wide") === wide;
  if (!keep) {
    const id = window.location.hash.slice(1);
    const target = id ? document.getElementById(id) : null;
    // A link straight to something inside keeps its group open, and an embedded view is the section itself on someone's page.
    fold.open =
      !shuts ||
      window.location.pathname.indexOf("/embed/") === 0 ||
      (target !== null && (fold.contains(target) || (fold.hasAttribute("data-anchored") && target.contains(fold))));
  }
  return shuts;
}

export const FOLD_BOOT = `(function(){var start=${foldAtStart.toString()};var seen=new MutationObserver(function(){document.querySelectorAll("details[data-shut]:not([data-settled])").forEach(function(d){d.setAttribute("data-settled","");start(d,false)});var id=location.hash.slice(1),at=id&&document.getElementById(id);for(var f=at&&at.closest("details");f;f=f.parentElement.closest("details"))f.open=true;var l=id&&document.querySelector('details[data-linked="'+CSS.escape(id)+'"]');if(l)l.open=true});seen.observe(document.documentElement,{childList:true,subtree:true});document.addEventListener("DOMContentLoaded",function(){seen.disconnect()})})();`;
